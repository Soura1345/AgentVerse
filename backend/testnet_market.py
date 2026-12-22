"""Opt-in signed integration. Run with a fresh registry and isolated Stellar CLI config."""

import argparse
import os
import re
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from fastapi.testclient import TestClient
from langchain_core.messages import AIMessage


def cli(*args):
    return subprocess.check_output(["stellar", *args], text=True).strip()


def invoke(contract, actor, method, *args):
    result = subprocess.run(
        [
            "stellar",
            "contract",
            "invoke",
            "--network",
            "testnet",
            "--source-account",
            actor,
            "--id",
            contract,
            "--",
            method,
            *args,
        ],
        text=True,
        capture_output=True,
    )
    print(result.stderr, flush=True)
    result.check_returncode()
    match = re.search(r"tx/([0-9a-f]{64})", result.stderr)
    return match[1] if match else result.stdout.strip()


def main(contract, escrow=None):
    publishers = [cli("keys", "address", f"avcreator{i}") for i in (1, 2)]
    buyer = cli("keys", "address", "avbuyer")
    os.environ.update(
        PYTHON_DOTENV_DISABLED="1",
        APP_ENV="test",
        DATABASE_URL="",
        REGISTRY_ID=contract,
        ESCROW_V2_ID=escrow or "",
        AGENT_PUBLISHER=publishers[0],
        VERCEL="",
        VERCEL_ENV="",
        GEMINI_API_KEY="offline",
    )
    from app import document_agent, catalog, history, orders
    from app.main import app
    from migrate import migrate

    client = TestClient(app)
    with (
        TemporaryDirectory() as temp,
        patch.object(orders, "DB", Path(temp) / "test.sqlite"),
        patch.object(orders, "identity", return_value=buyer),
        patch.object(document_agent, "ChatGoogleGenerativeAI") as model,
    ):
        model.return_value.invoke.return_value = AIMessage(
            content="Synthetic answer [p. 2]"
        )
        migrate(orders.DB)
        if escrow:
            from app.events import ingest
            from attest import deliver
            from stellar_sdk import SorobanServer

            with SorobanServer(history.RPC) as rpc:
                first_ledger = rpc.get_health().latest_ledger
        for i, owner in enumerate(publishers, 1):
            kind = "csv" if i == 1 else "pdf"
            draft = catalog.Draft(
                agent=2,
                name="Synthetic " + kind,
                amount=str(i * 10000),
                active=True,
                description="Integration",
                category="Research",
                template=kind,
                sample="Synthetic",
                max_items=25,
            )
            import json

            invoke(
                contract,
                f"avcreator{i}",
                "publish",
                "--owner",
                owner,
                "--id",
                "2",
                "--listing",
                json.dumps(
                    dict(name=draft.name, active=True, price_stroops=draft.amount)
                ),
            )
            with orders.database(orders.DB) as db:
                catalog.save(db, owner, draft)
                catalog.index(db, owner, draft, True)
            file = Path(__file__).with_name("sample." + kind)
            response = client.post(
                "/api/orders",
                data={
                    "agent": 2,
                    "publisher": owner,
                    "amount": draft.amount,
                    "revision": 1,
                },
                files={"file": (file.name, file.read_bytes())},
            )
            assert response.is_success, response.text
            nonce = response.json()["id"]
            path = "/api/orders/" + nonce
            params = ["--buyer", buyer, "--nonce", nonce]
            assert client.post(path + "/quote").status_code == 200
            tx = invoke(
                escrow or contract,
                "avbuyer",
                "hire",
                *params,
                "--owner",
                owner,
                "--id",
                "2",
                "--amount",
                draft.amount,
            )
            if escrow:
                # Simulate a lost response. Recover by indexing the contract instead of resubmitting.
                ingest(escrow, first_ledger)
            else:
                with orders.database(orders.DB) as db:
                    history.record(db, orders.owned(db, nonce, buyer), "fund", tx)
            funded = client.get(path).json()
            assert (
                funded["status"] == "Funded"
                and funded["transactions"][0]["confirmation"] == "confirmed"
            ), funded
            result = client.post(path + "/run").json()
            if result["status"] in ("Queued", "Running"):
                from app.jobs import work_once

                work_once()
                result = client.get(path).json()
            assert ("mean 100" if i == 1 else "Synthetic answer") in result["answer"], (
                result
            )
            if escrow:
                deliver("avdelivery")
                assert client.get(path).json()["payment"] == "Delivered"
                invoke(escrow, "avbuyer", "accept", *params)
                ingest(escrow)
                assert len(client.get(path).json()["transactions"]) == 3
            else:
                tx = invoke(contract, "avbuyer", "settle", *params)
                assert client.post(
                    path + "/receipt", json={"tx_hash": tx, "action": "release"}
                ).is_success
            final = client.get(path).json()
            assert (
                final["status"] == "Released"
                and final["owner"] == owner
                and final["amount"] == draft.amount
            )
            print("verified", kind, owner, nonce, flush=True)
        assert len(client.get("/agents").json()) == 2
        import csv, io
        from datetime import datetime, timezone

        day = datetime.now(timezone.utc).date()
        for i, owner in enumerate(publishers, 1):
            with patch.object(orders, "identity", return_value=owner):
                path = f"/api/studio/dashboard?start={day}&end={day}"
                data = client.get(path).json()
                assert (
                    data["totals"]["released"] == str(i * 10000)
                    and len(data["events"]) == 1
                ), data
                rows = list(
                    csv.DictReader(io.StringIO(client.get(path + "&export=true").text))
                )
                assert len(rows) == 1 and int(rows[0]["released"]) == i * 10000
                print("Verified creator CSV", owner, rows[0]["tx_hash"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--isolated-testnet-registry", required=True)
    parser.add_argument("--isolated-testnet-escrow")
    args = parser.parse_args()
    main(args.isolated_testnet_registry, args.isolated_testnet_escrow)
