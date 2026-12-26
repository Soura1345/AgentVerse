"""Wallet-scoped preferences, buyer metrics and notification controls."""

from typing import Literal

from fastapi import APIRouter, HTTPException, Path, Request
from pydantic import BaseModel, Field

from app import catalog, orders, trust
from app.storage import database, transaction

router = APIRouter()


@router.get("/agents/{publisher}/{agent_id}")
def listing(publisher: str, agent_id: int = Path(ge=1, le=2**32 - 1)):
    orders.check_mode()
    with database(orders.DB) as db:
        if not orders.REGISTRY:
            catalog.seed(db)
        items = catalog.listings(db, "" if publisher == "demo" else publisher, agent_id)
        if not items:
            raise HTTPException(404, "Listing unavailable.")
        return trust.enrich(db, items)[0]


@router.get("/dashboard/overview")
def overview(request: Request):
    user = orders.identity(request)
    with database(orders.DB) as db:
        rows = db.execute(
            """SELECT o.agent,o.owner,o.execution,o.payment,t.stroops
          FROM orders o LEFT JOIN escrow_transfers t ON t.order_id=o.id AND t.kind='released'
          WHERE o.network='testnet' AND o.verified_buyer=? AND o.buyer=?""",
            (user, user),
        ).fetchall()
        favorites = db.execute(
            "SELECT count(*) AS n FROM favorites WHERE wallet=? AND registry=?",
            (user, orders.REGISTRY),
        ).fetchone()["n"]
        unread = db.execute(
            "SELECT count(*) AS n FROM alerts WHERE wallet=? AND seen=0", (user,)
        ).fetchone()["n"]
    ready = sum(row["execution"] == "Ready" for row in rows)
    failed = sum(row["execution"] == "Failed" for row in rows)
    return {
        "total_tasks": len(rows),
        "completed_tasks": ready,
        "failed_tasks": failed,
        "pending_tasks": sum(
            r["execution"] not in ("Ready", "Failed")
            and r["payment"] not in ("Released", "Refunded")
            for r in rows
        ),
        "total_spent_stroops": str(
            sum(
                int(r["stroops"])
                for r in rows
                if r["payment"] == "Released" and r["stroops"]
            )
        ),
        "unique_agents_used": len({(r["owner"], r["agent"]) for r in rows}),
        "favorite_agents": favorites,
        "unread": unread,
    }


class Preferences(BaseModel, extra="forbid"):
    theme: Literal["system", "dark", "light"] = "system"
    reduce_motion: bool = False


def preferences(db, user):
    row = db.execute(
        "SELECT theme,reduce_motion FROM user_preferences WHERE wallet=?", (user,)
    ).fetchone()
    return Preferences(**dict(row)) if row else Preferences()


@router.get("/preferences")
def read_preferences(request: Request):
    user = orders.identity(request)
    with database(orders.DB) as db:
        return preferences(db, user)


@router.patch("/preferences")
def save_preferences(request: Request, body: Preferences):
    user = orders.identity(request, True)
    with database(orders.DB) as db, transaction(db):
        db.execute(
            """INSERT INTO user_preferences VALUES (?,?,?) ON CONFLICT(wallet) DO UPDATE SET
        theme=CASE WHEN ?=1 THEN excluded.theme ELSE user_preferences.theme END,
        reduce_motion=CASE WHEN ?=1 THEN excluded.reduce_motion ELSE user_preferences.reduce_motion END""",
            (
                user,
                body.theme,
                int(body.reduce_motion),
                int("theme" in body.model_fields_set),
                int("reduce_motion" in body.model_fields_set),
            ),
        )
        return preferences(db, user)


class Alert(BaseModel, extra="forbid"):
    order_id: str = Field(max_length=128)
    event: str = Field(max_length=100)
    seen: bool


@router.post("/community/alert")
def mark(request: Request, body: Alert):
    user = orders.identity(request, True)
    with database(orders.DB) as db:
        if not db.execute(
            "UPDATE alerts SET seen=? WHERE wallet=? AND order_id=? AND event=?",
            (int(body.seen), user, body.order_id, body.event),
        ).rowcount:
            raise HTTPException(404, "Alert unavailable.")
    return {"seen": body.seen}
