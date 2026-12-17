import hashlib
import os
import secrets
import time
from pathlib import Path

from fastapi import APIRouter, File, Form, Header, HTTPException, UploadFile
from stellar_sdk import SorobanServer, StrKey, scval, xdr

from app import document_agent
from app.csv_agent import analyze_csv
from app.storage import check_upload, database, reserve

router = APIRouter()
DB = Path(__file__).resolve().parents[1] / "orders.sqlite"
REGISTRY = os.getenv("REGISTRY_ID", "")
PUBLISHER = os.getenv("AGENT_PUBLISHER", "")
SERVICES = {3: ("Document AI", 3), 2: ("DataMind AI", 10)}
if (REGISTRY or PUBLISHER) and not (
    StrKey.is_valid_contract(REGISTRY) and StrKey.is_valid_ed25519_public_key(PUBLISHER)
):
    raise RuntimeError("Set REGISTRY_ID to a contract ID and AGENT_PUBLISHER to a public account address.")


def ledger(key):
    try:
        with SorobanServer("https://soroban-testnet.stellar.org") as server:
            entry = server.get_contract_data(REGISTRY, key)
            if entry is None:
                return None
            data = xdr.LedgerEntryData.from_xdr(entry.xdr)
            return scval.to_native(data.contract_data.val)
    except Exception:
        raise HTTPException(503, "Cannot verify Testnet state. Refresh before retrying.") from None


def listing(agent):
    if agent not in SERVICES:
        raise HTTPException(404, "Unknown agent.")
    name, price = SERVICES[agent]
    value = {"active": True, "name": name, "price_stroops": price * 10**7}
    if REGISTRY:
        value = ledger(scval.to_vec([scval.to_address(PUBLISHER), scval.to_uint32(agent)]))
        if not value:
            return None
    return dict(agent=agent, name=value["name"], active=value["active"],
                amount=str(value["price_stroops"]), registry=REGISTRY, owner=PUBLISHER)


def check_mode():
    if not REGISTRY and (os.getenv("VERCEL_ENV") == "production" or os.getenv("APP_ENV") == "production"):
        raise HTTPException(503, "Testnet payments are not configured.")


@router.get("/ready")
def ready():
    check_mode()
    with database(DB) as db:
        db.execute("SELECT id FROM orders LIMIT 1")
    return {"status": "ready", "payments": "testnet" if REGISTRY else "demo",
            "storage": "postgres" if os.getenv("DATABASE_URL") else "sqlite",
            "documents": bool(os.getenv("GEMINI_API_KEY"))}


@router.get("/agents")
def agents():
    check_mode()
    return [item for agent in SERVICES if (item := listing(agent))]


@router.post("/orders")
def create(agent: int = Form(), amount: str = Form(), buyer: str = Form(""),
           question: str = Form("", max_length=1000), file: UploadFile = File()):
    check_mode()
    item = listing(agent)
    if not item or not item["active"] or amount != item["amount"]:
        raise HTTPException(409, "Listing changed. Refresh the marketplace.")
    if REGISTRY and not StrKey.is_valid_ed25519_public_key(buyer):
        raise HTTPException(400, "Connect a Testnet wallet.")
    data = file.file.read(document_agent.LIMIT + 1)
    if len(data) > document_agent.LIMIT:
        raise HTTPException(413, "Choose a file up to 5 MiB.")
    with database(DB) as db:
        check_upload(db, len(data))
    if agent == 3:
        document_agent.extract({"pdf": data})
        if not os.getenv("GEMINI_API_KEY"):
            raise HTTPException(503, "Configure Gemini before hiring Document AI.")
    else:
        analyze_csv(data)
    secret = secrets.token_hex(32)
    nonce = hashlib.sha256(secret.encode()).hexdigest()
    with database(DB) as db:
        db.execute("""INSERT INTO orders (id, registry, owner, buyer, agent, name, amount,
                   filename, question, input, status, started, answer, error) VALUES (?,?,?,?,?,?,?,?,?,?,'Awaiting funding',0,'','')""",
                   (nonce, REGISTRY, PUBLISHER, buyer, agent, item["name"], amount,
                    file.filename, question, data))
    return {"secret": secret}


def load(db, secret):
    nonce = hashlib.sha256(secret.encode()).hexdigest()
    row = db.execute("SELECT * FROM orders WHERE id=? AND registry=? AND owner=?",
                     (nonce, REGISTRY, PUBLISHER)).fetchone()
    if not row:
        raise HTTPException(404, "Order unavailable.")
    order = dict(row)
    order["refund_at"] = 0
    if REGISTRY and order["status"] not in ("Released", "Refunded"):
        key = scval.to_vec([scval.to_address(order["buyer"]), scval.to_bytes(bytes.fromhex(nonce))])
        escrow = ledger(key)
        if escrow is None:
            if order["status"] != "Awaiting funding":
                raise HTTPException(409, "Escrow unavailable. Check Testnet.")
        else:
            if (escrow["owner"].address != PUBLISHER or escrow["id"] != order["agent"]
                    or str(escrow["amount"]) != order["amount"]):
                raise HTTPException(409, "Escrow details differ from the order.")
            order["refund_at"] = escrow["refund_at"] if escrow["status"] == 0 else 0
            if escrow["status"] in (1, 2):
                order["status"] = {1: "Released", 2: "Refunded"}[escrow["status"]]
                db.execute("UPDATE orders SET status=?, input=NULL, question='' WHERE id=?", (order["status"], nonce))
            elif order["status"] == "Awaiting funding":
                db.execute("UPDATE orders SET status='Funded' WHERE id=? AND status='Awaiting funding'", (nonce,))
                order["status"] = "Funded"
    if order["status"] == "Running" and time.time() - order["started"] > 600:
        db.execute("UPDATE orders SET status='Failed' WHERE id=? AND status='Running' AND started=?",
                   (nonce, order["started"]))
        order["status"] = "Failed"
    return order


@router.post("/orders/{action}")
def handle(action: str, authorization: str = Header()):
    check_mode()
    with database(DB) as db:
        order = load(db, authorization.removeprefix("Bearer "))
        nonce = order["id"]
        status = order["status"]
        if action == "run" and status in ("Funded", "Failed"):
            if order["input"] is None:
                raise HTTPException(409, "Upload expired. Request a refund when available.")
            if order["agent"] == 3:
                reserve(db, "documents", 86400, 25)
            started = int(time.time())
            claimed = db.execute("""UPDATE orders SET status='Running', started=?, error=''
                                    WHERE id=? AND status=?""", (started, nonce, status))
            if claimed.rowcount:
                execute(db, order, started)
        elif not REGISTRY and (action, status) in {
            ("fund", "Awaiting funding"), ("release", "Ready"), ("refund", "Failed")
        }:
            target = {"fund": "Funded", "release": "Released", "refund": "Refunded"}[action]
            db.execute("""UPDATE orders SET status=?, input=CASE WHEN ?='Funded' THEN input ELSE NULL END
                          WHERE id=? AND status=?""", (target, target, nonce, status))
        elif action == "status":
            return public(order)
        else:
            raise HTTPException(409, "Action unavailable. Refresh your task.")
        return public(load(db, authorization.removeprefix("Bearer ")))


def public(order):
    return {key: order[key] for key in (
        "id", "registry", "owner", "buyer", "agent", "name", "amount", "filename",
        "status", "answer", "error", "refund_at",
    )}


def execute(db, order, started):
    try:
        if order["agent"] == 3:
            result = document_agent.workflow.invoke({"pdf": order["input"], "question": order["question"]})
            answer = result["answer"]
        else:
            answer = analyze_csv(order["input"])
    except Exception as exc:
        message = exc.detail if isinstance(exc, HTTPException) else "Processing failed. Try again."
        db.execute("""UPDATE orders SET status='Failed', error=?
                      WHERE id=? AND status='Running' AND started=?""", (message, order["id"], started))
    else:
        db.execute("""UPDATE orders SET status='Ready', answer=?, input=NULL, question=''
                      WHERE id=? AND status='Running' AND started=?""", (answer, order["id"], started))
