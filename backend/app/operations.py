"""Structured telemetry. Only fixed event names, numeric metrics and generated IDs."""

import json, os, secrets, time
from contextvars import ContextVar
from fastapi import HTTPException
from app.storage import database

request_id = ContextVar("request_id", default=None)


def log(event, *, status=None, started=None, count=None):
    entry = {"event": event, "request_id": request_id.get() or secrets.token_hex(16)}
    if type(status) == int:
        entry["status"] = status
    if started is not None:
        entry["latency_ms"] = round((time.monotonic() - started) * 1000)
    if type(count) == int:
        entry["count"] = count
    print(json.dumps(entry, separators=(",", ":")), flush=True)


def failure(category):
    # Metrics must never roll back a settlement or open the default development file.
    from app import orders

    if not os.getenv("DATABASE_URL") and not os.path.isfile(orders.DB):
        return
    try:
        with database(orders.DB) as db:
            db.execute(
                """INSERT INTO incident_counts VALUES (?,?,1) ON CONFLICT(minute,category)
            DO UPDATE SET incidents=incident_counts.incidents+1""",
                (int(time.time()) // 60, category),
            )
    except Exception:
        log("alert.telemetry_unavailable")


async def trace(request, call_next):
    token = request_id.set(secrets.token_hex(16))
    started = time.monotonic()
    try:
        response = await call_next(request)
        response.headers["X-Request-ID"] = request_id.get()
        log("request", status=response.status_code, started=started)
        if response.status_code >= 500:
            log("alert.request_failure", status=response.status_code)
        return response
    except Exception:
        from fastapi.responses import JSONResponse

        log("alert.request_failure", status=500, started=started)
        return JSONResponse(
            {"detail": "Service unavailable. Refresh task history before retrying."},
            503,
            headers={"X-Request-ID": request_id.get(), "Cache-Control": "no-store"},
        )
    finally:
        request_id.reset(token)


def paused(db):
    row = db.execute("SELECT paused FROM operations WHERE singleton=1").fetchone()
    return os.getenv("PAUSE_NEW_ORDERS", "0") != "0" or not row or bool(row["paused"])


def sales(db):
    if paused(db):
        raise HTTPException(
            503,
            "New orders paused. Existing tasks and settlements remain available in Tasks.",
        )


def inspect(db, now=None):
    now = int(time.time()) if now is None else now
    db.execute("DELETE FROM incident_counts WHERE minute<?", (now // 60 - 1440,))
    metrics = {}
    for row in db.execute(
        "SELECT category,SUM(incidents) AS n FROM incident_counts WHERE minute>=? GROUP BY category",
        (now // 60 - 9,),
    ).fetchall():
        if (
            row["category"] in ("provider", "worker", "reconciliation")
            and row["n"] >= 3
        ):
            metrics[row["category"]] = int(row["n"])

    def count(name, sql, *args):
        n = db.execute("SELECT COUNT(*) AS n FROM " + sql, args).fetchone()["n"]
        if n:
            metrics[name] = n

    count(
        "queue_age",
        "worker_jobs WHERE (state='Queued' AND created<?) OR (state='Running' AND lease_until<?)",
        now - 300,
        now,
    )
    count(
        "pending_receipts",
        "order_transactions WHERE confirmation='pending' AND submitted_at<?",
        now - 300,
    )
    count(
        "drift",
        """orders o WHERE network='testnet' AND payment IN ('Released','Refunded')
        AND NOT EXISTS (SELECT 1 FROM escrow_transfers t WHERE t.order_id=o.id AND t.stroops=o.amount
        AND t.kind=CASE WHEN o.payment='Released' THEN 'released' ELSE 'refunds' END)""",
    )
    held = db.execute("""SELECT amount,registry_version,deadline FROM orders WHERE network='testnet'
        AND payment IN ('Funded','Delivered','Disputed')""").fetchall()
    total = sum(int(r["amount"]) for r in held)
    log("held_stroops", count=total)
    if total >= int(os.getenv("ALERT_HELD_STROOPS", "10000000000")):
        metrics["unsettled_balance"] = len(held)
    overdue = sum(
        1
        for r in held
        if r["registry_version"] == 2 and (r["deadline"] or 0) <= now + 3600
    )
    if overdue:
        metrics["settlement_due"] = overdue
    return metrics


def notify(db, metrics):
    now = int(time.time())
    for r in db.execute("SELECT category FROM service_alerts").fetchall():
        if r["category"] not in metrics:
            db.execute("DELETE FROM service_alerts WHERE category=?", (r["category"],))
    for category, n in metrics.items():
        db.execute(
            """INSERT INTO service_alerts VALUES (?,?,?,?) ON CONFLICT(category)
        DO UPDATE SET checked=excluded.checked, occurrences=excluded.occurrences""",
            (category, now, now, n),
        )
        log("alert." + category, count=n)
