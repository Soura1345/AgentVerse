"""Disposable demo and signed-wallet workspace integration checks."""

import base64
import os
import subprocess
import tempfile
import time
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from app import alerts, lab, orders, uploads
from app.main import app
from migrate import migrate
from test_recovery import OWNER, REGISTRY, auth, buyer, domain, login, server, wrong


def run():
    with (
        tempfile.TemporaryDirectory() as root,
        patch.multiple(
            orders, DB=Path(root) / "db", REGISTRY="", PUBLISHER="", ESCROW_V2=""
        ),
        patch.dict(
            os.environ,
            APP_ENV="test",
            VERCEL="",
            DATABASE_URL="",
            VERCEL_ENV="",
            PAUSE_NEW_ORDERS="0",
            SEP10_HOME_DOMAIN=domain,
            SEP10_WEB_AUTH_DOMAIN=domain,
            SEP10_SIGNING_SEED=server.secret,
        ),
        patch.object(
            auth,
            "authority",
            side_effect=lambda key: (1, [auth.Ed25519PublicKeySigner(key, 1)]),
        ),
    ):
        migrate(orders.DB)
        assert not migrate(orders.DB)
        demo = TestClient(app)
        assert demo.get("/api/agents/demo/2").json()["template"] == "csv"
        assert demo.get("/agents/demo/4").status_code == 404
        assert demo.get("/workflows").status_code == 401
        demo.headers.update({"X-AV-Demo": "a" * 64})
        plans = "/api/workflows"
        assert (
            demo.post(
                plans, json={"name": "Bad", "steps": ["summary", "csv"]}
            ).status_code
            == 422
        )
        plan = demo.post(
            plans, json={"name": "Report", "steps": ["csv", "summary", "report"]}
        ).json()
        path = plans + "/" + plan["id"]
        data = {"run_id": "1" * 32, "text": "units\n80\n120", "revision": 1}
        result = demo.post(path + "/run", json=data)
        assert result.is_success, result.text
        assert "mean 100" in result.json()["outputs"][-1]["text"]
        assert demo.post(path + "/run", json=data).status_code == 409
        assert (
            demo.post(
                path + "/run", json={**data, "run_id": "2" * 32, "text": "a,b\n1"}
            ).status_code
            == 422
        )
        history = demo.get("/workflow-runs").json()
        assert history["usage"]["runs"] == 2 and "units" not in str(history)
        assert demo.get("/workflow-runs/" + "2" * 32).json()["state"] == "Failed"
        assert (
            demo.patch(
                path, json={"revision": 1, "name": "New", "steps": ["summary"]}
            ).json()["revision"]
            == 2
        )
        assert demo.post(path + "/run", json=data).status_code == 409
        demo.headers["X-AV-Demo"] = "b" * 64
        assert (
            demo.get(path).status_code == 404
            and demo.get("/workflow-runs/" + "1" * 32).status_code == 404
        )
        assert demo.delete(path).status_code == 404
        demo.headers["X-AV-Demo"] = "a" * 64
        assert demo.delete(path).is_success
        assert (
            demo.post(
                "/playground/run", json={**data, "agent": "gemini", "consent": True}
            ).status_code
            == 403
        )
        with patch.object(lab, "DAILY", 2):
            assert (
                demo.post(
                    "/playground/run",
                    json={**data, "agent": "summary", "run_id": "3" * 32},
                ).status_code
                == 429
            )
        orders.REGISTRY = REGISTRY
        c, other = login(buyer), login(wrong)
        assert c.patch("/api/preferences", json={"theme": "dark"}).is_success
        assert c.patch("/preferences", json={"reduce_motion": True}).json() == {
            "theme": "dark",
            "reduce_motion": True,
        }
        assert other.get("/preferences").json()["theme"] == "system"
        assert (
            c.patch(
                "/preferences", headers={"X-CSRF-Token": "bad"}, json={"theme": "light"}
            ).status_code
            == 403
        )
        nonce = "9" * 64
        with orders.database(orders.DB) as db:
            db.execute(
                """INSERT INTO orders(id,registry,listing_registry,agent,owner,buyer,verified_buyer,amount,status,payment,execution)
            VALUES (?,?,?,2,?,?,?,'500','Released','Released','Ready')""",
                (nonce, REGISTRY, REGISTRY, OWNER, buyer.public_key, buyer.public_key),
            )
            alerts.emit(db, nonce, "Released")
            db.execute(
                "INSERT INTO escrow_transfers VALUES (?,'released',?,2,?,'500')",
                (nonce, "7" * 64, int(time.time())),
            )
        assert c.get("/api/dashboard/overview").json()["total_spent_stroops"] == "500"
        assert other.get("/dashboard/overview").json()["total_tasks"] == 0
        toggle = {"event": "Released", "order_id": nonce, "seen": True}
        assert other.post("/community/alert", json=toggle).status_code == 404
        assert c.post("/community/alert", json=toggle).is_success
        assert c.get("/dashboard/overview").json()["unread"] == 0
        flow = c.post(
            plans, json={"name": "AI", "steps": ["keywords", "gemini"]}
        ).json()
        url = plans + "/" + flow["id"] + "/run"
        assert other.post(url, json=data).status_code == 404
        with (
            patch.dict(os.environ, LAB_GEMINI="1", GEMINI_API_KEY="offline"),
            patch.object(
                lab.document_agent, "generate", return_value={"answer": "test [p. 1]"}
            ) as model,
        ):
            body = {**data, "run_id": "4" * 32}
            assert c.post(url, json=body).status_code == 403
            assert c.post(url, json={**body, "consent": True}).is_success
            assert model.call_args.args[0]["pages"] == ["units · 1\n120 · 1"]
            steps = ["csv", "summary", "keywords", "gemini", "report"]
            monthly = c.post(
                plans, json={"name": "Monthly figures", "steps": steps}
            ).json()
            sample = Path(__file__).with_name("sample.csv").read_text()
            with patch.object(uploads, "parse", side_effect=OSError):
                result = c.post(
                    f"{plans}/{monthly['id']}/run",
                    json={
                        "run_id": "5" * 32,
                        "revision": monthly["revision"],
                        "text": sample,
                        "question": "What are the details?",
                        "consent": True,
                    },
                )
                assert result.is_success, result.text
                outputs = result.json()["outputs"]
                assert [item["step"] for item in outputs] == steps
                assert "mean 100" in outputs[0]["text"]
                assert "units — 1 missing" in outputs[0]["text"]
                assert model.call_args.args[0]["pages"] == [outputs[2]["text"]]
                assert "test [p. 1]" in outputs[-1]["text"]
                trial = {"agent": "csv", "run_id": "6" * 32, "text": sample}
                assert c.post("/api/playground/run", json=trial).is_success
                for text, status in [("PKarchive", 422), ("x" * 32769, 413)]:
                    res = c.post(
                        "/api/playground/run",
                        json={**trial, "run_id": "7" * 32, "text": text},
                    )
                    assert res.status_code == status
        pdf = Path(__file__).with_name("sample.pdf").read_bytes()
        pdf_input = {"agent": "pdf", "text": base64.b64encode(pdf).decode()}
        run_process = subprocess.run

        def isolated(args, **kwargs):
            assert args[1] == "-I" and kwargs["env"] == {}
            # Simulate a deployment where site packages are outside Python's
            # default search path and must be located by the parser.
            return run_process([args[0], "-S", *args[1:]], **kwargs)

        with patch.object(uploads.subprocess, "run", side_effect=isolated):
            result = c.post(
                "/api/playground/run", json={**pdf_input, "run_id": "8" * 32}
            )
            assert result.is_success, result.text
            text = result.json()["outputs"][0]["text"]
            assert "[p. 1]" in text and "[p. 2]" in text and "DataMind" in text
        with patch.object(uploads.subprocess, "run", side_effect=OSError):
            result = c.post(
                "/api/playground/run", json={**pdf_input, "run_id": "9" * 32}
            )
            assert result.status_code == 503 and "reader" in result.json()["detail"]
        with orders.database(orders.DB) as db:
            uploads.cleanup(db, int(time.time()) + 31 * 86400)
            assert db.execute("SELECT count(*) n FROM lab_runs").fetchone()["n"] == 0
    print("Workspace checks passed")


if __name__ == "__main__":
    run()
