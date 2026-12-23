"""Independent SEP-10 browser sessions, migration and interrupted payment checks."""

import os
import tempfile
import time
from pathlib import Path
from unittest.mock import patch, Mock
from types import SimpleNamespace
from maintain_storage import maintain

from app import auth, history, orders
from migrate import migrate
from stellar_sdk import Account, Address, Network, TransactionBuilder, scval
from test_auth import browser, buyer, domain, origin, server, sign, verify, wrong
from test_migrations import OWNER, REGISTRY, isolated_postgres


def login(wallet):
    client = browser()
    challenge = client.get("/api/auth/challenge", params={"account": wallet.public_key}).json()
    session = verify(client, sign(challenge["transaction"], wallet)).json()
    client.headers.update({"Origin": origin, "X-CSRF-Token": session["csrf"]})
    return client


def run(url=""):
    with (
        tempfile.TemporaryDirectory() as temp,
        patch.multiple(orders, DB=Path(temp) / "db", REGISTRY=REGISTRY, ESCROW_V2="", PUBLISHER=OWNER),
        patch.dict(
            os.environ,
            APP_ENV="test",
            VERCEL="",
            DATABASE_URL=url,
            SEP10_HOME_DOMAIN=domain,
            SEP10_WEB_AUTH_DOMAIN=domain,
            SEP10_SIGNING_SEED=server.secret,
        ),
        patch.object(
            auth, "authority", side_effect=lambda key: (1, [auth.Ed25519PublicKeySigner(key, 1)])
        ),
        patch.object(orders, "ledger") as ledger,
    ):
        if url:
            migrate(url=url)
        else:
            migrate(orders.DB)
        first, second, other = login(buyer), login(buyer), login(wrong)
        # Verify owner-scoped editing and listing discovery with two real sessions.
        with patch.dict(os.environ, APPROVED_CREATORS=buyer.public_key + "," + wrong.public_key):
            for client, template in ((first, "csv"), (other, "pdf")):
                draft = dict(
                    agent=2,
                    name=template,
                    template=template,
                    max_items=10,
                    active=True,
                    amount="500",
                    category="Research",
                    sample="Example",
                    description="Synthetic",
                )
                assert (
                    client.post("/api/studio/drafts", json={**draft, "url": "forbidden"}).status_code
                    == 422
                )
                assert client.post("/api/studio/drafts", json=draft).is_success
                ledger.return_value = {"name": template, "price_stroops": 499, "active": True}
                assert client.post("/api/studio/publish", json=draft).status_code == 409
                ledger.return_value["price_stroops"] = 500
                assert client.post("/api/studio/publish", json=draft).json()["moderation"] == "approved"
            listings = first.get("/api/agents").json()
            assert {(r["owner"], r["template"]) for r in listings} == {
                (buyer.public_key, "csv"),
                (wrong.public_key, "pdf"),
            }
            assert second.get("/api/studio/drafts").json()[0]["template"] == "csv"
            assert other.get("/api/studio/drafts").json()[0]["template"] == "pdf"
        secret = "synthetic-old-secret"
        nonce = auth.digest(secret)
        path = "/api/orders/" + nonce
        with orders.database(orders.DB) as db:
            db.execute(
                """INSERT INTO orders (id,registry,owner,buyer,agent,amount,status,payment,
                execution,template,answer,upload_expires,result_expires,filename_expires)
                VALUES (?,?,?,?,2,'123','Ready','Funded','Ready','csv','private result',0,?,0)""",
                (nonce, REGISTRY, OWNER, buyer.public_key, int(time.time()) + 3600),
            )
        ledger.return_value = dict(owner=Address(OWNER), id=2, amount=123, status=0, refund_at=3600)
        assert first.get(path).status_code == 404
        assert other.post("/api/orders/claim", json={"secret": secret}).status_code == 404
        assert first.post("/api/orders/claim", json={"secret": nonce}).status_code == 404
        assert first.post("/api/orders/claim", json={"secret": secret}).is_success
        assert second.get(path).json()["answer"] == "private result"
        assert second.get("/api/orders?status=Ready&limit=1").json()["items"][0]["id"] == nonce
        for suffix in ("", "/result"):
            assert other.get(path + suffix).status_code == 404
        for suffix in ("/download", "/run", "/quote"):
            assert other.post(path + suffix).status_code == 404
        assert (
            first.post("/api/orders/status", headers={"Authorization": "Bearer " + secret}).status_code
            == 401
        )

        envelope = (
            TransactionBuilder(Account(buyer.public_key, 1), Network.TESTNET_NETWORK_PASSPHRASE, 100)
            .append_invoke_contract_function_op(
                REGISTRY,
                "settle",
                [
                    scval.to_address(buyer.public_key),
                    scval.to_bytes(bytes.fromhex(nonce)),
                    scval.to_bool(False),
                ],
            )
            .set_timeout(120)
            .build()
        )
        body = {"action": "release", "envelope": envelope.to_xdr()}
        assert other.post(path + "/transactions", json=body).status_code == 404
        assert first.post(path + "/transactions", json={**body, "action": "refund"}).status_code == 422
        assert first.post(path + "/transactions", json=body).json()["hash"] == envelope.hash_hex()
        with patch.object(history, "SorobanServer") as rpc:
            tx = rpc.return_value.__enter__.return_value.get_transaction.return_value
            tx.status.value = "NOT_FOUND"
            tx.latest_ledger_close_time = int(time.time())
            assert second.get(path).json()["transactions"][0]["confirmation"] == "pending"
            assert second.post(path + "/transactions", json=body).status_code == 409
            tx.status.value = "SUCCESS"
            tx.envelope_xdr = envelope.to_xdr()
            tx.ledger = 42
            ledger.return_value["status"] = 1
            restored = second.get(path).json()
            assert restored["payment"] == "Released"
            assert restored["transactions"][0]["confirmation"] == "confirmed"


def restore_rehearsal():
    args = SimpleNamespace(ledger=1000, apply="test-operator", restore=True, alert=False)
    server = Mock()
    key = scval.to_vec([scval.to_address(buyer.public_key), scval.to_bytes(bytes(32))])
    server.get_contract_data.side_effect = [None, SimpleNamespace(live_until_ledger=301000)]
    with patch("maintain_storage.subprocess.run") as command:
        maintain(server, args, REGISTRY, key)
        flags = command.call_args.args[0]
        assert flags[:3] == ["stellar", "contract", "restore"] and key.to_xdr() in flags
        assert server.get_contract_data.call_count == 2


if __name__ == "__main__":
    restore_rehearsal()
    run()
    if os.getenv("TEST_DATABASE_URL"):
        with isolated_postgres(os.environ["TEST_DATABASE_URL"]) as db:
            run(db)
    print("PASS: independent sessions, legacy claim and interrupted settlement")
