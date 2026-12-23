"""Run only with disposable CLI identities and registry."""

import json, os, sys, tempfile
from pathlib import Path
from unittest.mock import patch
from testnet_market import cli, invoke
from test_templates import fixtures
from fastapi.testclient import TestClient


def release(registry):
    owner = cli("keys", "address", "avcreator1")
    buyer = cli("keys", "address", "avbuyer")
    os.environ.update(
        PYTHON_DOTENV_DISABLED="1",
        APP_ENV="test",
        DATABASE_URL="",
        REGISTRY_ID=registry,
        ESCROW_V2_ID="",
        AGENT_PUBLISHER=owner,
        VERCEL="",
        RELEASED_TEMPLATES="",
    )
    from app import orders, catalog, jobs, uploads
    from app.main import app
    from migrate import migrate

    client = TestClient(app)
    with (
        tempfile.TemporaryDirectory() as root,
        patch.object(orders, "DB", Path(root) / "db"),
        patch.object(orders, "identity", return_value=buyer),
    ):
        migrate(orders.DB)
        for i, (kind, (data, expected)) in enumerate(fixtures.items(), 4):
            draft = catalog.Draft(
                agent=i,
                name=["Resume AI", "Code Review AI", "Research AI"][i - 4],
                amount="10000",
                active=True,
                description="Isolated synthetic test",
                category="Research",
                template=kind,
                sample=expected,
                max_items=100,
            )
            invoke(
                registry,
                "avcreator1",
                "publish",
                "--owner",
                owner,
                "--id",
                str(i),
                "--listing",
                json.dumps(
                    dict(name=draft.name, active=True, price_stroops=draft.amount)
                ),
            )
            with orders.database(orders.DB) as db:
                catalog.save(db, owner, draft)
                catalog.index(db, owner, draft, True)
                assert not catalog.listings(db, owner, i)
            with patch.object(catalog, "enabled", return_value=True):
                res = client.post(
                    "/orders",
                    data=dict(agent=i, publisher=owner, amount=draft.amount),
                    files={"file": ("source.txt", data)},
                )
                assert res.is_success, res.text
                nonce = res.json()["id"]
                path = "/orders/" + nonce
                assert client.post(path + "/quote").is_success
            params = ["--buyer", buyer, "--nonce", nonce]

            def receipt(action, tx):
                assert client.post(
                    path + "/receipt", json=dict(action=action, tx_hash=tx)
                ).is_success
                return client.get(path).json()

            tx = invoke(
                registry,
                "avbuyer",
                "hire",
                *params,
                "--owner",
                owner,
                "--id",
                str(i),
                "--amount",
                draft.amount,
            )
            assert receipt("fund", tx)["payment"] == "Funded"
            for first in (True, False):
                assert client.post(path + "/run").is_success
                if first:
                    with patch.object(uploads, "parse", side_effect=TimeoutError):
                        jobs.work_once()
                    assert client.get(path).json()["execution"] == "Failed"
                else:
                    jobs.work_once()
                    result = client.get(path).json()
                    assert expected in result["answer"], result
            tx = invoke(registry, "avbuyer", "settle", *params)
            assert receipt("release", tx)["payment"] == "Released"
            with orders.database(orders.DB) as db:
                assert (
                    db.execute(
                        "SELECT stroops FROM escrow_transfers WHERE order_id=? AND kind='released'",
                        (nonce,),
                    ).fetchone()["stroops"]
                    == "10000"
                )
            print("PASS", kind, tx, flush=True)


if __name__ == "__main__":
    release(sys.argv[1])
