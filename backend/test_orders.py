"""Offline order lifecycle checks. Run with python test_orders.py."""

from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from app import document_agent, orders
from app.main import app
from fastapi.testclient import TestClient
from langchain_core.messages import AIMessage
from migrate import migrate
from stellar_sdk import Address, Keypair, scval

client = TestClient(app)
root = Path(__file__).parent


def create(agent, amount, filename, buyer="", data=None):
    return client.post(
        "/orders",
        data={"agent": agent, "amount": amount, "buyer": buyer, "publisher": orders.PUBLISHER},
        files={"file": (filename, data if data is not None else (root / filename).read_bytes())},
    )


def action(secret, name, code=200):
    r = client.post("/orders/" + name, headers={"Authorization": "Bearer " + secret})
    assert r.status_code == code, r.text
    if name == "run" and code == 200 and r.json()["status"] == "Queued":
        assert orders.jobs.work_once()
        return action(secret, "status")
    return r.json()


with (
    TemporaryDirectory() as folder,
    patch.object(orders, "DB", Path(folder) / "db"),
    patch.multiple(orders, REGISTRY="", PUBLISHER=""),
    patch.dict(
        orders.os.environ,
        GEMINI_API_KEY="offline",
        APP_ENV="test",
        VERCEL="",
        VERCEL_ENV="",
        DATABASE_URL=orders.os.getenv("TEST_DATABASE_URL", ""),
    ),
    patch.object(document_agent, "ChatGoogleGenerativeAI") as model,
):
    url = orders.os.getenv("TEST_DATABASE_URL")
    if url:
        migrate(url=url)
    else:
        migrate(orders.DB)
    assert client.get("/api/health").json() == {"status": "healthy"}
    assert client.get("/api/ready").json()["status"] == "ready"
    with patch.dict(orders.os.environ, VERCEL_ENV="production"):
        assert client.get("/api/agents").status_code == 503
        assert create(2, "100000000", "sample.csv").status_code == 503
    with patch.dict(orders.os.environ, VERCEL="1", DATABASE_URL=""):
        assert client.get("/api/ready").status_code == 503
    catalog = client.get("/api/agents")
    assert catalog.status_code == 200 and catalog.json() == client.get("/agents").json()
    created = client.post(
        "/api/orders",
        data={"agent": 2, "amount": "100000000"},
        files={"file": ("sample.csv", (root / "sample.csv").read_bytes())},
    )
    assert created.status_code == 200, created.text
    headers = {"Authorization": "Bearer " + created.json()["secret"]}
    status = client.post("/api/orders/status", headers=headers)
    assert status.status_code == 200 and status.json()["status"] == "Awaiting funding"

    model.return_value.invoke.return_value = AIMessage(content="10 XLM [p. 2]")
    action("unknown", "status", 404)
    assert create(2, "1", "sample.csv").status_code == 409
    assert create(2, "100000000", "sample.csv", data=b"a,b\n1,2,3").status_code == 422
    for item in client.get("/agents").json():
        pdf = item["agent"] == 3
        r = create(item["agent"], item["amount"], "sample.pdf" if pdf else "sample.csv")
        assert r.status_code == 200, r.text
        secret = r.json()["secret"]
        action(secret, "run", 409)
        assert action(secret, "fund")["status"] == "Funded"
        action(secret, "fund", 409)
        action(secret, "release", 409)
        ready = action(secret, "run")
        assert ready["status"] == "Ready", ready
        assert ("[p. 2]" if pdf else "mean 100") in ready["answer"]
        assert "input" not in ready
        action(secret, "run", 409)
        assert action(secret, "release")["status"] == "Released"
        assert action(secret, "status")["answer"] == ready["answer"]
        action(secret, "refund", 409)
    for retry in (True, False):
        secret = create(3, "30000000", "sample.pdf").json()["secret"]
        action(secret, "fund")
        model.return_value.invoke.side_effect = RuntimeError()
        assert action(secret, "run")["status"] == "Failed"
        model.return_value.invoke.side_effect = None
        if retry:
            assert action(secret, "run")["status"] == "Ready"
        else:
            assert action(secret, "refund")["status"] == "Refunded"
            action(secret, "run", 409)

    assert create(2, "100000000", "invalid.csv", data=b"n\n" + b"1" * 4194304).status_code == 413
    assert create(2, "100000000", "bad.csv", data=b"a\n\x00").status_code == 422
    old = create(2, "100000000", "sample.csv").json()["secret"]
    with orders.database(orders.DB) as db:
        db.execute("UPDATE orders SET upload_expires=1 WHERE id=?", (orders.auth.digest(old),))
        orders.uploads.cleanup(db)
        assert (
            db.execute("SELECT input FROM orders WHERE id=?", (orders.auth.digest(old),)).fetchone()[
                "input"
            ]
            is None
        )
    action(old, "fund", 409)

    buyer, owner = (Keypair.random().public_key for _ in range(2))
    with (
        patch.multiple(orders, REGISTRY="contract", PUBLISHER=owner),
        patch.object(orders, "ledger") as rpc,
    ):
        rpc.return_value = {"name": "CSV", "active": True, "price_stroops": 123}
        with orders.database(orders.DB) as db:
            orders.catalog.seed(db)
        with patch.object(orders, "identity", return_value=buyer) as session:
            nonce = create(2, "123", "sample.csv", owner).json()["id"]
            path = "/api/orders/" + nonce
            rpc.return_value = None
            assert client.get(path).json()["buyer"] == buyer
            assert client.post(path + "/run").json()["status"] == "Awaiting funding"
            assert rpc.call_args.args[0] == scval.to_vec(
                [scval.to_address(buyer), scval.to_bytes(bytes.fromhex(nonce))]
            )
            rpc.return_value = dict(owner=Address(owner), id=2, amount=1, status=0, refund_at=3600)
            assert client.post(path + "/run").status_code == 409
            rpc.return_value["amount"] = 123
            for _ in range(2):
                assert client.post(path + "/run").json()["status"] == "Queued"
            with orders.database(orders.DB) as db:
                abandoned = orders.jobs.claim(db)
                assert abandoned and not orders.jobs.claim(db)
                db.execute("UPDATE worker_jobs SET lease_until=0 WHERE order_id=?", (nonce,))
            assert orders.jobs.work_once()
            orders.jobs.finish(abandoned, "obsolete")
            assert client.get(path).json()["status"] == "Ready"
            rpc.return_value["status"] = 1
            assert TestClient(app).get(path).json()["status"] == "Released"
            headers = {"X-Download": client.post(path + "/download").json()["token"]}
            assert "mean 100" in client.get(path + "/result", headers=headers).text
            assert client.get(path + "/result", headers=headers).status_code == 403
            session.return_value = owner
            assert client.get(path).status_code == client.get(path + "/result").status_code == 404
            assert client.post(path + "/run").status_code == 404
            assert not client.get("/api/orders").json()["items"]
print("PASS: shared orders, funding checks, execution, settlement, retry and refund")

if orders.os.getenv("TEST_DATABASE_URL"):
    import secrets

    from app.storage import reserve
    from fastapi import HTTPException

    with patch.dict(orders.os.environ, DATABASE_URL=orders.os.environ["TEST_DATABASE_URL"]):
        with orders.database(orders.DB) as db:
            scope = "check-" + secrets.token_hex(8)
            with patch("app.storage.time.time", return_value=60):
                reserve(db, scope, 60, 2, 2)
                try:
                    reserve(db, scope, 60, 2)
                except HTTPException as exc:
                    assert exc.status_code == 429
                else:
                    raise AssertionError("Quota bypass")
            with patch("app.storage.time.time", return_value=120):
                reserve(db, scope, 60, 2)
            db.execute("DELETE FROM order_limits WHERE scope=?", (scope,))
    print("PASS: PostgreSQL rate limit and window reset")
