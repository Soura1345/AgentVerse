"""No live model, account or database. Exercise outage, rollback and reconciliation."""

import io, os, contextlib, tempfile
from pathlib import Path
from unittest.mock import patch, Mock
from fastapi.testclient import TestClient
from langchain_core.messages import AIMessage
from app import document_agent, orders, operations, jobs, events
from app.main import app
from migrate import migrate


def run():
    logs = io.StringIO()
    with (
        tempfile.TemporaryDirectory() as folder,
        patch.multiple(
            orders, DB=Path(folder) / "ops", REGISTRY="", ESCROW_V2="", PUBLISHER=""
        ),
        patch.dict(
            os.environ,
            APP_ENV="test",
            DATABASE_URL="",
            GEMINI_API_KEY="offline",
            GEMINI_MODEL="primary",
            GEMINI_FALLBACK_MODEL="backup",
            VERCEL="",
            VERCEL_ENV="",
        ),
        patch.object(document_agent, "ChatGoogleGenerativeAI") as model,
        contextlib.redirect_stdout(logs),
    ):
        migrate(orders.DB)
        api = TestClient(app)

        def create():
            return api.post(
                "/api/orders",
                data={
                    "agent": 3,
                    "amount": "30000000",
                    "question": "sensitive-question",
                },
                files={
                    "file": ("secret-filename.pdf", Path("sample.pdf").read_bytes())
                },
            )

        secret = create().json()["secret"]
        headers = {"Authorization": "Bearer " + secret}

        def call(action):
            return api.post("/api/orders/" + action, headers=headers)

        funded = call("fund").json()
        model.return_value.invoke.side_effect = TimeoutError("private-provider-message")
        for attempt in range(2):
            assert call("run").json()["status"] == "Queued"
            assert jobs.work_once()
            assert "Try again" in call("status").json()["error"]
        with orders.database(orders.DB) as db:
            metrics = operations.inspect(db)
            assert metrics["provider"] == 4
            operations.notify(db, metrics)
            assert (
                db.execute("SELECT category FROM service_alerts").fetchone()["category"]
                == "provider"
            )
            db.execute("UPDATE operations SET paused=1")
        assert create().status_code == 503
        api = TestClient(app)
        assert migrate(orders.DB) == []
        assert call("status").json()["id"] == funded["id"]
        model.return_value.invoke.side_effect = [
            TimeoutError(),
            AIMessage(content="Recovered [p. 2]"),
        ]
        call("run")
        assert jobs.work_once()
        assert "Recovered" in call("status").json()["answer"]
        assert call("release").json()["payment"] == "Released"
        assert not api.get("/ready").json()["new_orders"]
        assert (
            call("status").headers["x-request-id"]
            != call("status").headers["x-request-id"]
        )
        with (
            patch.object(events, "SorobanServer") as server,
            patch.object(orders, "ESCROW_V2", "configured"),
        ):
            rpc = server.return_value.__enter__.return_value
            rpc.get_health.return_value = Mock(oldest_ledger=1, latest_ledger=18001)
            rpc.get_events.return_value = Mock(latest_ledger=18001, events=[])
            events.ingest("configured")
            assert [
                r.kwargs["start_ledger"] for r in rpc.get_events.call_args_list
            ] == [1, 9001, 18001]
            events.ingest("configured")
            assert rpc.get_events.call_count == 3
        text = logs.getvalue()
        assert (
            "alert.provider" in text
            and "model.failure" in text
            and "job.failed" in text
        )
        assert all(
            value not in text
            for value in [
                secret,
                "secret-filename",
                "sensitive-question",
                "private-provider-message",
                "Recovered",
            ]
        )
    print(
        "PASS provider outage, alert, pause, recovery, protected logs and empty event windows"
    )


if __name__ == "__main__":
    run()


def settlement_paths():
    from audit_paths import route
    from stellar_sdk import Address, Keypair

    owner = Keypair.random().public_key
    buyer = Keypair.random().public_key
    row = dict(
        id="00" * 32,
        owner=owner,
        buyer=buyer,
        registry="legacy",
        listing_registry="legacy",
        registry_version=1,
        payment="Funded",
        agent=2,
        amount="123",
    )
    state = dict(status=0, id=2, owner=Address(owner), amount=123, refund_at=90)
    with patch.multiple(orders, REGISTRY="legacy", ESCROW_V2="candidate"):
        assert "--refund" in route(row, state)[0]
        row.update(registry="candidate", registry_version=2)
        state.update(
            asset=Address(orders.CHAIN.asset),
            version=2,
            buyer=Address(buyer),
            nonce=bytes(32),
            fee=0,
            deadline=123,
        )
        for status, action in [
            (0, "finalize refund"),
            (3, "finalize release"),
            (4, "resolve"),
        ]:
            instruction, deadline = route(row, dict(state, status=status))
            assert action in instruction and deadline == 123
        for mismatch in (
            None,
            dict(state, amount=1),
            dict(state, fee=1),
            dict(state, buyer=Address(owner)),
        ):
            try:
                route(row, mismatch)
            except ValueError:
                continue
            raise AssertionError("unverified payment path")
    print("PASS legacy and v2 payment paths")


if __name__ == "__main__":
    settlement_paths()
