import hashlib
import json
import os
import secrets
import time
from pathlib import Path

from fastapi import (
    APIRouter,
    File,
    Form,
    Header,
    HTTPException,
    Query,
    Request,
    UploadFile,
)
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field
from stellar_sdk import SorobanServer, StrKey, scval, xdr

from app import csv_agent, reports, auth, catalog, history, jobs, uploads
from app.storage import check_upload, database, reserve

router = APIRouter()
DB = Path(__file__).resolve().parents[1] / "orders.sqlite"
REGISTRY = os.getenv("REGISTRY_ID", "")
ESCROW_V2 = os.getenv("ESCROW_V2_ID", "")
if ESCROW_V2 and (
    not REGISTRY or not StrKey.is_valid_contract(ESCROW_V2) or ESCROW_V2 == REGISTRY
):
    raise RuntimeError("Configure a separate Testnet v2 contract and listing registry.")
PUBLISHER = os.getenv("AGENT_PUBLISHER", "")
if (REGISTRY or PUBLISHER) and not (
    StrKey.is_valid_contract(REGISTRY) and StrKey.is_valid_ed25519_public_key(PUBLISHER)
):
    raise RuntimeError(
        "Set REGISTRY_ID to a contract ID and AGENT_PUBLISHER to a public account address."
    )


def ledger(key, registry=None):
    try:
        with SorobanServer("https://soroban-testnet.stellar.org") as server:
            entry = server.get_contract_data(registry or REGISTRY, key)
            if entry is None:
                return None
            data = xdr.LedgerEntryData.from_xdr(entry.xdr)
            return scval.to_native(data.contract_data.val)
    except Exception:
        raise HTTPException(
            503, "Cannot verify Testnet state. Refresh before retrying."
        ) from None


def check_mode():
    if not REGISTRY and (
        os.getenv("VERCEL_ENV") == "production" or os.getenv("APP_ENV") == "production"
    ):
        raise HTTPException(503, "Testnet payments are not configured.")


@router.get("/ready")
def ready():
    check_mode()
    with database(DB) as db:
        db.execute(
            "SELECT verified_buyer, execution, listing_registry FROM orders LIMIT 1"
        )
    return {
        "status": "ready",
        "payments": "testnet" if REGISTRY else "demo",
        "storage": "postgres" if os.getenv("DATABASE_URL") else "sqlite",
        "documents": bool(os.getenv("GEMINI_API_KEY")),
    }


@router.get("/agents")
def agents():
    check_mode()
    with database(DB) as db:
        if not REGISTRY:
            catalog.seed(db)
        from app import trust

        return trust.enrich(db, catalog.listings(db))


@router.post("/orders")
def create(
    request: Request,
    agent: int = Form(),
    amount: str = Form(),
    publisher: str = Form(""),
    revision: int = Form(1),
    question: str = Form("", max_length=1000),
    file: UploadFile = File(),
    extra: list[UploadFile] = File(default=[]),
):
    check_mode()
    if file.size and file.size > uploads.LIMIT:
        raise HTTPException(413, "Choose a file up to 4 MiB.")
    buyer = identity(request, True) if REGISTRY else ""
    with database(DB) as db:
        if not REGISTRY:
            catalog.seed(db)
        uploads.budget(db, request, buyer)
        item = catalog.quote(db, publisher, agent, amount, revision)
        check_upload(db, file.size or 0)
    if extra and (item["template"] != "pdf" or len(extra) > 2):
        raise HTTPException(422, "Up to three PDFs.")
    data = b""
    parts = []
    chars = scans = 0
    for upload in [file, *extra]:
        chunk, result = catalog.validate(upload, item["template"], item["max_items"])
        data += chunk
        if len(data) > uploads.LIMIT:
            raise HTTPException(413, "Combined limit is 4 MiB.")
        count = 0
        if item["template"] == "pdf":
            count = len(result["pages"])
            scans += result["scans"]
            chars += sum(map(len, result["pages"]))
        elif item["template"] == "csv":
            csv_agent.ask(result, question)
        parts.append(dict(hash=reports.digest(chunk), size=len(chunk), count=count))
        if (
            scans > 3
            or chars > 50000
            or sum(p["count"] for p in parts) > item["max_items"]
        ):
            raise HTTPException(413, "Combined page, OCR or character limit exceeded.")
    if item["template"] == "pdf" and not os.getenv("GEMINI_API_KEY"):
        raise HTTPException(503, "Configure Gemini before hiring Document AI.")
    now = int(time.time())
    secret = secrets.token_hex(32)
    nonce = hashlib.sha256(secret.encode()).hexdigest()
    with database(DB) as db:
        db.execute(
            """INSERT INTO orders (id, registry, listing_registry, registry_version, owner, buyer, agent, name, amount,
                   filename, question, input, verified_buyer, upload_id, upload_expires, filename_expires, result_expires, template, listing_version, parameters, execution_version, payment, execution, status, started, answer, error) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'Awaiting funding','Idle','Awaiting funding',0,'','')""",
            (
                nonce,
                ESCROW_V2 or REGISTRY,
                REGISTRY,
                2 if ESCROW_V2 else 1,
                publisher,
                buyer,
                agent,
                item["name"],
                amount,
                file.filename,
                question,
                data,
                buyer or None,
                secrets.token_hex(24),
                now + 86400,
                now + 604800,
                now + 2592000,
                item["template"],
                revision,
                json.dumps({"max_items": item["max_items"], "parts": parts}),
                catalog.TEMPLATES[item["template"]][1],
            ),
        )
    return {"id": nonce} if REGISTRY else {"secret": secret}


def identity(request, write=False):
    if not REGISTRY:
        raise HTTPException(404, "Testnet orders are disabled.")
    if write:
        with database(DB) as db:
            return auth.authenticated(db, request)["account"]
    return auth.session(request)["account"]


def owned(db, nonce, account):
    row = db.execute(
        """SELECT * FROM orders WHERE id=? AND network='testnet'
        AND verified_buyer=? AND buyer=?""",
        (nonce, account, account),
    ).fetchone()
    if not row:
        raise HTTPException(404, "Order unavailable.")
    return dict(row)


def load(db, secret):
    nonce = hashlib.sha256(secret.encode()).hexdigest()
    row = db.execute(
        "SELECT * FROM orders WHERE id=? AND registry=? AND owner=?",
        (nonce, REGISTRY, PUBLISHER),
    ).fetchone()
    if not row:
        raise HTTPException(404, "Order unavailable.")
    return sync(db, dict(row))


def sync(db, order):
    nonce = order["id"]
    order["refund_at"] = 0
    order["deadline"] = order["deadline"] or 0
    if order["registry"] and order["status"] not in ("Released", "Refunded"):
        key = scval.to_vec(
            [scval.to_address(order["buyer"]), scval.to_bytes(bytes.fromhex(nonce))]
        )
        escrow = ledger(key, order["registry"])
        if escrow is None:
            if order["status"] != "Awaiting funding":
                raise HTTPException(409, "Escrow unavailable. Check Testnet.")
        else:
            if (
                escrow["owner"].address != order["owner"]
                or escrow["id"] != order["agent"]
                or str(escrow["amount"]) != order["amount"]
            ):
                raise HTTPException(409, "Escrow details differ from the order.")
            state = escrow["status"]
            if order["registry_version"] == 2:
                if (
                    escrow["version"] != 2
                    or escrow["buyer"].address != order["buyer"]
                    or escrow["nonce"].hex() != nonce
                    or escrow["fee"] != 0
                    or escrow["asset"].address
                    != "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC"
                ):
                    raise HTTPException(409, "Unexpected escrow terms.")
                order["deadline"] = escrow["deadline"]
            else:
                order["refund_at"] = escrow["refund_at"] if state == 0 else 0
            payment = {
                0: "Funded",
                1: "Released",
                2: "Refunded",
                3: "Delivered",
                4: "Disputed",
            }[state]
            if payment != order["payment"] or order["status"] == "Awaiting funding":
                if state in (1, 2):
                    order["status"] = payment
                    db.execute(
                        """UPDATE orders SET status=?,payment=?,input=NULL,question=''
                        WHERE id=? AND status NOT IN ('Released','Refunded')""",
                        (payment, payment, nonce),
                    )
                else:
                    if order["status"] == "Awaiting funding":
                        order["status"] = "Funded"
                    db.execute(
                        """UPDATE orders SET payment=?,deadline=?,
                        status=CASE WHEN status='Awaiting funding' THEN 'Funded' ELSE status END
                        WHERE id=? AND status NOT IN ('Released','Refunded')""",
                        (payment, order["deadline"], nonce),
                    )
                order["payment"] = payment
                from app.alerts import emit

                emit(db, nonce, payment)
    now = time.time()
    order["expired"] = order["input"] is None or order["upload_expires"] <= now
    if order["result_expires"] <= now:
        order["answer"] = ""
    if order["filename_expires"] <= now:
        order["filename"] = ""
    order["transactions"] = history.reconcile(db, order) if order["registry"] else []
    return order


class Claim(BaseModel):
    secret: str = Field(min_length=1, max_length=256)


@router.post("/orders/claim")
def claim(body: Claim, request: Request):
    buyer = identity(request, True)
    nonce = auth.digest(body.secret)
    with database(DB) as db:
        row = db.execute(
            """SELECT * FROM orders WHERE id=? AND buyer=?
            AND network='testnet' AND (verified_buyer IS NULL OR verified_buyer=?)""",
            (nonce, buyer, buyer),
        ).fetchone()
        if not row:
            raise HTTPException(404, "Order unavailable.")
        order = dict(row)
        if not order["verified_buyer"]:
            # Force a contract lookup even for a previously terminal order.
            original = order["status"]
            if original in ("Released", "Refunded"):
                order["payment"] = order["status"] = "Funded"
            checked = sync(db, order)
            if original in ("Released", "Refunded") and checked["status"] != original:
                raise HTTPException(409, "Cannot confirm the original settlement.")
            db.execute(
                """UPDATE orders SET verified_buyer=? WHERE id=? AND buyer=?
                          AND verified_buyer IS NULL""",
                (buyer, nonce, buyer),
            )
        return {"id": nonce}


@router.get("/orders")
def orders_page(
    request: Request,
    status: str = "",
    offset: int = Query(0, ge=0),
    limit: int = Query(10, ge=1, le=50),
):
    buyer = identity(request)
    with database(DB) as db:
        rows = db.execute(
            """SELECT id,status,created_at FROM orders WHERE network='testnet'
            AND verified_buyer=? AND buyer=? AND (?='' OR status=? OR payment=?)
            ORDER BY created_at DESC,id DESC LIMIT ? OFFSET ?""",
            (buyer, buyer, status, status, status, limit + 1, offset),
        ).fetchall()
        return {"items": [dict(r) for r in rows[:limit]], "more": len(rows) > limit}


@router.get("/orders/{nonce}")
def detail(nonce: str, request: Request):
    buyer = identity(request)
    with database(DB) as db:
        return public(sync(db, owned(db, nonce, buyer)))


@router.post("/orders/{nonce}/download")
def grant(nonce: str, request: Request):
    buyer = identity(request, True)
    with database(DB) as db:
        order = owned(db, nonce, buyer)
        if not order["answer"] or order["result_expires"] <= time.time():
            raise HTTPException(404, "No result.")
        token = secrets.token_urlsafe(32)
        db.execute(
            "INSERT INTO download_grants VALUES (?,?,?)",
            (auth.digest(token), nonce, int(time.time()) + 60),
        )
    return {"token": token}


@router.get("/orders/{nonce}/result")
def download(nonce: str, request: Request, token: str = Header("", alias="X-Download")):
    buyer = identity(request)
    with database(DB) as db:
        order = owned(db, nonce, buyer)
        if not order["answer"] or order["result_expires"] <= time.time():
            raise HTTPException(404, "No result.")
        if not db.execute(
            "DELETE FROM download_grants WHERE token_hash=? AND order_id=? AND expires_at>?",
            (auth.digest(token), nonce, int(time.time())),
        ).rowcount:
            raise HTTPException(403, "Download expired.")
        return PlainTextResponse(
            order["answer"],
            headers={
                "Content-Disposition": 'attachment; filename="result.txt"',
                "Cache-Control": "no-store",
            },
        )


class Receipt(BaseModel):
    action: str
    tx_hash: str = Field(pattern=r"^[0-9a-f]{64}$")


@router.post("/orders/{nonce}/receipt")
def import_receipt(nonce: str, body: Receipt, request: Request):
    account = identity(request, True)
    with database(DB) as db:
        order = owned(db, nonce, account)
        reserve(db, "receipt:" + account, 60, 30)
        with SorobanServer(history.RPC) as server:
            result = server.get_transaction(body.tx_hash)
        if result.status.value == "NOT_FOUND":
            raise HTTPException(409, "Transaction outside the current RPC history.")
        try:
            invocation = history.invocation(result.envelope_xdr)
            if invocation[0] != body.tx_hash or not history.matches(
                order, body.action, invocation
            ):
                raise ValueError
        except Exception:
            raise HTTPException(422, "Mismatched transaction.") from None
        state = "confirmed" if result.status.value == "SUCCESS" else "failed"
        history.capture(db, order, result)
        history.record(db, order, body.action, body.tx_hash, state, result.ledger)
        return {"confirmation": state}


def funding_check(db, order):
    if order["expired"] or order["status"] != "Awaiting funding":
        raise HTTPException(409, "Upload expired or payment already processed.")
    if order["listing_registry"] != REGISTRY:
        raise HTTPException(409, "Listing registry changed. Create a new order.")
    catalog.quote(
        db,
        order["owner"],
        order["agent"],
        order["amount"],
        order["listing_version"] or 1,
    )


@router.post("/orders/{nonce}/quote")
def check_quote(nonce: str, request: Request):
    buyer = identity(request, True)
    with database(DB) as db:
        order = sync(db, owned(db, nonce, buyer))
        funding_check(db, order)
        return public(order)


class Submission(BaseModel):
    action: str
    envelope: str = Field(max_length=65536)


@router.post("/orders/{nonce}/transactions")
def submission(nonce: str, body: Submission, request: Request):
    buyer = identity(request, True)
    with database(DB) as db:
        order = sync(db, owned(db, nonce, buyer))
        if any(tx["confirmation"] == "pending" for tx in order["transactions"]):
            raise HTTPException(
                409, "A transaction is pending. Refresh before signing again."
            )
        if body.action == "fund":
            funding_check(db, order)
        if order["payment"] in ("Released", "Refunded"):
            raise HTTPException(409, "Payment is final.")
        if body.action in ("deliver", "resolve"):
            raise HTTPException(403, "Operator action.")
        reserve(db, "receipt:" + buyer, 60, 30)
        return history.register(db, order, body.action, body.envelope)


@router.post("/orders/{nonce}/run")
def run(nonce: str, request: Request):
    buyer = identity(request, True)
    with database(DB) as db:
        order = sync(db, owned(db, nonce, buyer))
        if order["status"] in ("Funded", "Failed"):
            jobs.enqueue(db, order)
        return public(sync(db, owned(db, nonce, buyer)))


@router.post("/orders/{action}")
def handle(action: str, request: Request, authorization: str = Header()):
    check_mode()
    if REGISTRY:
        # Optional transition route still requires a verified session and CSRF.
        if action == "status" and time.time() < int(
            os.getenv("LEGACY_STATUS_UNTIL", "0")
        ):
            nonce = claim(Claim(secret=authorization.removeprefix("Bearer ")), request)[
                "id"
            ]
            return detail(nonce, request)
        raise HTTPException(
            401, "Sign in and claim this order with its original secret."
        )
    with database(DB) as db:
        order = load(db, authorization.removeprefix("Bearer "))
        nonce = order["id"]
        status = order["status"]
        if action == "run" and status in ("Funded", "Failed"):
            jobs.enqueue(db, order)
        elif not REGISTRY and (action, status) in {
            ("fund", "Awaiting funding"),
            ("release", "Ready"),
            ("refund", "Failed"),
        }:
            if action == "fund" and order["expired"]:
                raise HTTPException(409, "Upload expired.")
            target = {"fund": "Funded", "release": "Released", "refund": "Refunded"}[
                action
            ]
            db.execute(
                """UPDATE orders SET status=?, payment=?, input=CASE WHEN ?='Funded' THEN input ELSE NULL END
                          WHERE id=? AND status=?""",
                (target, target, target, nonce, status),
            )
        elif action == "status":
            return public(order)
        else:
            raise HTTPException(409, "Action unavailable. Refresh your task.")
        return public(load(db, authorization.removeprefix("Bearer ")))


def public(order):
    return {
        "structured": json.loads(order["structured"])
        if order["answer"] and order["structured"]
        else None,
        "pages": [
            p["count"] for p in json.loads(order["parameters"] or "{}").get("parts", [])
        ]
        if order["answer"]
        else [],
        "template": order["template"],
    } | {
        key: order[key]
        for key in (
            "id",
            "registry",
            "owner",
            "buyer",
            "agent",
            "name",
            "amount",
            "filename",
            "status",
            "answer",
            "error",
            "refund_at",
            "transactions",
            "expired",
            "attempt",
            "payment",
            "execution",
            "registry_version",
            "deadline",
        )
    }
