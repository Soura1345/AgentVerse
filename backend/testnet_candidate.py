"""Signed Testnet release rehearsal with a private disposable preview database."""

import os, json
from pathlib import Path
from unittest.mock import patch
from fastapi.testclient import TestClient
from stellar_sdk import Keypair
from langchain_core.messages import AIMessage
from testnet_market import cli, invoke
from test_templates import fixtures


def exercise():
    if (
        os.environ.get("APP_ENV") != "preview"
        or os.getenv("STELLAR_NETWORK") != "testnet"
        or os.environ.get("PYTHON_DOTENV_DISABLED") != "1"
    ):
        raise SystemExit("Use isolated preview with dotenv disabled.")
    cfg = Path(os.environ["XDG_CONFIG_HOME"])
    reg = (cfg / "registry").read_text().strip()
    escrow = (cfg / "escrow").read_text().strip()
    if reg != os.getenv("REGISTRY_ID") or escrow != os.getenv("ESCROW_V2_ID"):
        raise SystemExit("Candidate mismatch")
    owner = cli("keys", "address", "avcreator1")
    buyer = cli("keys", "address", "avbuyer")
    if owner == buyer or owner != os.environ["AGENT_PUBLISHER"]:
        raise SystemExit("Require isolated buyer and creator.")
    host = "candidate.test"
    os.environ.update(
        SEP10_HOME_DOMAIN=host,
        SEP10_WEB_AUTH_DOMAIN=host,
        SEP10_SIGNING_SEED=Keypair.random().secret,
        GEMINI_API_KEY="mock",
        APPROVED_CREATORS=owner,
    )
    from app import orders, jobs, document_agent
    from app.main import app
    from app.events import ingest

    orders.preflight()
    origin = "https://" + host

    def login(alias):
        account = cli("keys", "address", alias)
        c = TestClient(app, base_url=origin, headers={"origin": origin})
        assert c.get("/api/auth/session").status_code == 401
        challenge = c.get("/api/auth/challenge", params={"account": account}).json()
        assert challenge["network_passphrase"] == orders.CHAIN.passphrase
        signed = cli(
            "tx",
            "sign",
            "--network",
            "testnet",
            "--sign-with-key",
            alias,
            challenge["transaction"],
        )
        result = c.post(
            "/api/auth/verify",
            json={"transaction": signed},
            headers={"X-AV-Signin": "1"},
        )
        assert result.is_success, result.text
        c.headers.update({"X-CSRF-Token": result.json()["csrf"]})
        return c

    creator = login("avcreator1")
    c = login("avbuyer")
    print("Signed sessions established", flush=True)
    cases = [
        ("csv", Path("sample.csv").read_bytes(), "mean 100"),
        ("pdf", Path("sample.pdf").read_bytes(), "Synthetic"),
        *((k, *v) for k, v in fixtures.items()),
    ]
    journal = cfg / "candidate.json"
    progress = json.loads(journal.read_text()) if journal.exists() else {}
    for i, (kind, data, expected) in enumerate(cases + [cases[0]], 2):
        number = 2 if i == 7 else i
        key = str(i)
        info = progress.setdefault(key, {})
        if info.get("verified"):
            continue
        draft = dict(
            agent=number,
            name="Candidate " + kind,
            active=True,
            amount="10000",
            description="Synthetic preview",
            category="Research",
            template=kind,
            sample=expected,
            max_items=25,
        )
        if not info.get("nonce"):
            if i != 7:
                assert creator.post("/api/studio/drafts", json=draft).is_success
                invoke(
                    reg,
                    "avcreator1",
                    "publish",
                    "--owner",
                    owner,
                    "--id",
                    key,
                    "--listing",
                    json.dumps(
                        dict(name=draft["name"], active=True, price_stroops="10000")
                    ),
                )
                assert (
                    creator.post("/api/studio/publish", json=draft).json()["moderation"]
                    == "approved"
                )
            ext = kind if kind in ("csv", "pdf") else "txt"
            result = c.post(
                "/api/orders",
                data={
                    "agent": number,
                    "publisher": owner,
                    "amount": "10000",
                    "revision": 1,
                },
                files={"file": ("sample." + ext, data)},
            )
            assert result.is_success, result.text
            info["nonce"] = result.json()["id"]
            journal.write_text(json.dumps(progress))
        nonce = info["nonce"]
        path = "/api/orders/" + nonce
        args = ["--buyer", buyer, "--nonce", nonce]

        def task():
            result = c.get(path)
            assert result.is_success, result.text
            return result.json()

        def sign(actor, method, *extra):
            tx = invoke(escrow, actor, method, *args, *extra)
            info[method] = tx
            journal.write_text(json.dumps(progress))

        if task()["payment"] == "Awaiting funding":
            assert c.post(path + "/quote").is_success
            sign(
                "avbuyer",
                "hire",
                "--owner",
                owner,
                "--id",
                str(number),
                "--amount",
                "10000",
            )
        if task()["execution"] != "Ready":
            assert c.post(path + "/run").is_success
            with patch.object(document_agent, "ChatGoogleGenerativeAI") as model:
                model.return_value.invoke.return_value = AIMessage(
                    content="Synthetic result [p. 2]"
                )
                assert jobs.work_once()
        t = task()
        assert expected in t["answer"], t.get("error")
        if t["payment"] == "Funded":
            sign("avdelivery", "deliver")
        if task()["payment"] == "Delivered":
            sign("avbuyer", "dispute" if i == 7 else "accept")
        if task()["payment"] == "Disputed":
            sign("avresolver", "resolve", "--refund")
        status = "Refunded" if i == 7 else "Released"
        assert task()["payment"] == status
        ingest(escrow)
        with orders.database(orders.DB) as db:
            rows = db.execute(
                "SELECT kind,stroops FROM escrow_transfers WHERE order_id=?", (nonce,)
            ).fetchall()
            assert {r["kind"]: r["stroops"] for r in rows} == {
                "pending": "10000",
                ("refunds" if i == 7 else "released"): "10000",
            }
        info["verified"] = status
        journal.write_text(json.dumps(progress))
        print("Verified", kind, status, flush=True)
    c.cookies.clear()
    assert c.get("/api/orders").status_code == 401
    c = login("avbuyer")
    assert {r["id"] for r in c.get("/api/orders").json()["items"]} == {
        p["nonce"] for p in progress.values()
    }
    assert "mean 100" in c.get("/api/orders/" + progress["2"]["nonce"]).json()["answer"]
    totals = creator.get("/api/studio/dashboard").json()["totals"]
    assert totals == dict(pending="0", released="50000", refunds="10000", fees="0"), (
        totals
    )
    print("PASS cleared session recovery and reconciliation", totals)


if __name__ == "__main__":
    exercise()
