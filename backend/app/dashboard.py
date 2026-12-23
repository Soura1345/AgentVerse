import csv
import io
import json
from datetime import date, datetime, time, timezone
from fastapi import APIRouter, Request, Response, HTTPException
from app import orders
from app.storage import database

router = APIRouter(prefix="/studio")


def report(db, owner, start, end):
    def epoch(d):
        return int(datetime.combine(d, time.min, timezone.utc).timestamp())

    lo, hi = epoch(start), epoch(end) + 86400
    if lo >= hi:
        raise HTTPException(422, "Invalid date range.")
    agents = {}

    def agent(i, name):
        return agents.setdefault(
            i,
            dict(id=i, name=name, orders=0, ready=0, failed=0, released=0, refunded=0),
        )

    for r in db.execute(
        """SELECT a.listing_id,v.metadata FROM agents a JOIN agent_versions v
      USING(network,registry,publisher,listing_id) WHERE network='testnet' AND registry=? AND publisher=? AND v.revision=a.live_version""",
        (orders.REGISTRY, owner),
    ).fetchall():
        agent(r["listing_id"], json.loads(r["metadata"])["name"])
    totals = dict(pending=0, released=0, refunds=0, fees=0)
    events = []
    failures = []
    missing = 0
    rows = db.execute(
        """SELECT o.id,o.agent,o.name,o.execution,o.payment,o.created_at,
        t.kind,t.stroops,t.tx_hash,t.ledger,t.closed FROM orders o
        LEFT JOIN escrow_transfers t ON t.order_id=o.id AND t.stroops=o.amount
        WHERE o.network='testnet' AND o.owner=? AND o.listing_registry=?
        ORDER BY o.id,t.closed DESC,t.ledger DESC, CASE WHEN t.kind='pending' THEN 1 ELSE 0 END""",
        (owner, orders.REGISTRY),
    ).fetchall()
    seen = set()
    for row in rows:
        created = datetime.fromisoformat(str(row["created_at"]))
        if not created.tzinfo:
            created = created.replace(tzinfo=timezone.utc)
        group = agent(row["agent"], row["name"])
        first = row["id"] not in seen
        seen.add(row["id"])
        kind = row["kind"]
        if first and lo <= created.timestamp() < hi:
            group["orders"] += 1
            group["ready"] += row["execution"] == "Ready"
            group["failed"] += row["execution"] == "Failed"
            group["released"] += kind == "released"
            group["refunded"] += kind == "refunds"
            missing += row["payment"] in ("Released", "Refunded") and kind not in (
                "released",
                "refunds",
            )
        if not kind or not lo <= row["closed"] < hi:
            continue
        if kind == "pending" and (
            not first or row["payment"] not in ("Funded", "Delivered", "Disputed")
        ):
            continue
        totals[kind] += int(row["stroops"])
        events.append(
            {
                k: row[k]
                for k in ("agent", "closed", "kind", "stroops", "ledger", "tx_hash")
            }
        )
    if not agents:
        raise HTTPException(403, "Publish a listing first.")
    for r in db.execute(
        """SELECT o.agent,j.attempt,j.created FROM worker_jobs j JOIN orders o ON j.order_id=o.id
       WHERE o.network='testnet' AND o.owner=? AND o.listing_registry=? AND j.state='Failed' AND j.created>=? AND j.created<? ORDER BY j.created DESC""",
        (owner, orders.REGISTRY, lo, hi),
    ).fetchall():
        failures.append(dict(r))
    return dict(
        agents=list(agents.values()),
        totals={k: str(v) for k, v in totals.items()},
        events=sorted(events, key=lambda e: -e["closed"]),
        failed=failures,
        unverified=missing,
    )


@router.get("/dashboard")
def dashboard(
    request: Request,
    start: date = date(1970, 1, 1),
    end: date = date.max,
    export: bool = False,
):
    owner = orders.identity(request)
    with database(orders.DB) as db:
        data = report(db, owner, start, end)
    if not export:
        return data
    buf = io.StringIO()
    out = csv.writer(buf)
    out.writerow(
        ["agent", "utc", "ledger", "tx_hash", "pending", "released", "refunds", "fees"]
    )
    for e in data["events"]:
        out.writerow(
            [
                e["agent"],
                datetime.fromtimestamp(e["closed"], timezone.utc).isoformat(),
                e["ledger"],
                e["tx_hash"],
                *[e["stroops"] if e["kind"] == k else "0" for k in data["totals"]],
            ]
        )
    return Response(
        buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=settlements.csv"},
    )
