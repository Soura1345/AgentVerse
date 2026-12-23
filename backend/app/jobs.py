"""At-least-once execution with leased jobs and fenced result writes."""

import json
import secrets
import time

from fastapi import HTTPException

from app import operations, csv_agent, reports, orders, uploads
from app.storage import database, reserve, transaction

LEASE = 300


def enqueue(db, order):
    if order["expired"]:
        raise HTTPException(409, "Upload expired. Request a refund when eligible.")
    with transaction(db):
        changed = db.execute(
            """UPDATE orders SET status='Queued', execution='Queued', error='',
            attempt=attempt+1 WHERE id=? AND attempt=? AND status IN ('Funded','Failed')
            AND payment='Funded' AND input IS NOT NULL AND upload_expires>?""",
            (order["id"], order["attempt"], int(time.time())),
        )
        if changed.rowcount:
            db.execute(
                """INSERT INTO worker_jobs(order_id,attempt,state,created)
                VALUES (?,?,'Queued',?)""",
                (order["id"], order["attempt"] + 1, int(time.time())),
            )


def claim(db):
    now = int(time.time())
    token = secrets.token_hex(16)
    with transaction(db):
        row = db.execute(
            """UPDATE worker_jobs SET state='Running',lease_token=?,lease_until=?,claims=claims+1
            WHERE (order_id,attempt) IN (SELECT order_id,j.attempt FROM worker_jobs j JOIN orders o ON j.order_id=o.id
                WHERE o.network=? AND COALESCE(o.registry,'') IN (?,?) AND state IN ('Queued','Running') AND lease_until<=?
                ORDER BY created,order_id LIMIT 1)
            AND state IN ('Queued','Running') AND lease_until<=? RETURNING *""",
            (
                token,
                now + LEASE,
                "testnet" if orders.REGISTRY else "simulated",
                orders.REGISTRY,
                orders.ESCROW_V2 or orders.REGISTRY,
                now,
                now,
            ),
        ).fetchone()
        if not row:
            return None
        db.execute(
            """UPDATE orders SET status='Running',execution='Running',started=?
            WHERE id=? AND attempt=? AND status IN ('Queued','Running')""",
            (now, row["order_id"], row["attempt"]),
        )
        return dict(row)


def active_order(job):
    with database(orders.DB) as db:
        row = db.execute(
            "SELECT * FROM orders WHERE id=?", (job["order_id"],)
        ).fetchone()
        order = orders.sync(db, dict(row))
        if (
            order["status"] != "Running"
            or order["payment"] != "Funded"
            or order["attempt"] != job["attempt"]
            or order["expired"]
            or (order["registry_version"] == 2 and time.time() >= order["deadline"])
        ):
            raise HTTPException(
                409, "Escrow closed or input expired. Check refund eligibility."
            )
        return order


def finish(job, answer="", error="", structured=None):
    state = "Failed" if error else "Ready"
    with database(orders.DB) as db, transaction(db):
        if not db.execute(
            """UPDATE worker_jobs SET state=?,lease_token=NULL
                WHERE order_id=? AND attempt=? AND lease_token=? AND lease_until>?""",
            (
                state,
                job["order_id"],
                job["attempt"],
                job["lease_token"],
                int(time.time()),
            ),
        ).rowcount:
            return
        changed = db.execute(
            """UPDATE orders SET status=?,execution=?,answer=?,error=?,structured=?,
            input=CASE WHEN ?='Ready' THEN NULL ELSE input END,
            question=CASE WHEN ?='Ready' THEN '' ELSE question END
            WHERE id=? AND attempt=? AND status='Running' AND payment='Funded'""",
            (
                state,
                state,
                answer,
                error,
                json.dumps(structured) if structured else None,
                state,
                state,
                job["order_id"],
                job["attempt"],
            ),
        )

        from app.alerts import emit

        if changed.rowcount:
            emit(db, job["order_id"], state)


def work_once():
    with database(orders.DB) as db:
        job = claim(db)
    if not job:
        return False
    token = operations.request_id.set(secrets.token_hex(16))
    started = time.monotonic()
    operations.log("job.running")
    try:
        if job["claims"] > 3:
            raise HTTPException(
                409,
                "Worker interrupted repeatedly. Retry or request an eligible refund.",
            )
        order = active_order(job)
        if order["execution_version"] != 1:
            raise HTTPException(
                409, "Execution version unavailable. Contact the operator."
            )
        structured = None
        if order["template"] == "pdf":
            with database(orders.DB) as db:
                reserve(db, "documents", 86400, 25)
                if order["buyer"]:
                    reserve(db, "model:" + order["buyer"], 86400, 8)
            parts = []
            offset = 0
            for p in json.loads(order["parameters"]).get(
                "parts", [{"size": len(order["input"])}]
            ):
                parts.append(
                    uploads.parse(order["input"][offset : offset + p["size"]], "pdf")
                )
                offset += p["size"]
            answer = reports.answer(parts, order["question"])
            if not order["registry"] and len(parts) == 1:
                answer = answer.replace("[D1 p.", "[p.")
        elif order["template"] == "csv":
            structured = uploads.parse(order["input"], "csv")
            answer = csv_agent.ask(structured, order["question"])
        elif order["template"] in ("resume", "code", "research"):
            answer = uploads.parse(order["input"], order["template"])["text"]
        else:
            raise HTTPException(409, "Unknown execution template.")
        active_order(job)
        finish(job, answer, structured=structured)
        operations.log("job.ready", started=started)
    except HTTPException as exc:
        operations.log("job.failed", status=exc.status_code, started=started)
        operations.failure("worker")
        finish(job, error=exc.detail)
    except Exception:
        operations.log("job.failed", status=500, started=started)
        operations.failure("worker")
        finish(job, error="Processing failed. Retry with the same escrow.")
    finally:
        operations.request_id.reset(token)
    return True


def serve(stop):
    next_cleanup = 0
    while not stop.is_set():
        try:
            if time.monotonic() >= next_cleanup:
                with database(orders.DB) as db:
                    uploads.cleanup(db)
                next_cleanup = time.monotonic() + 300
            if work_once():
                continue
        except Exception:
            operations.log("alert.worker_storage")
        stop.wait(1)
