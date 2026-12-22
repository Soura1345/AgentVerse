import secrets, time
from typing import Literal
from fastapi import APIRouter, Request, HTTPException, Query
from pydantic import BaseModel, Field
from app import orders, catalog, alerts
from app.storage import database, transaction, reserve

router = APIRouter(prefix="/community")


def enrich(db, items):
    verified = {
        r["publisher"]
        for r in db.execute(
            "SELECT publisher FROM creator_checks WHERE registry=? AND approved=1",
            (orders.REGISTRY,),
        ).fetchall()
    }
    scores = {
        (r["owner"], r["agent"]): r
        for r in db.execute(
            """SELECT o.owner,o.agent,AVG(r.stars) AS score,count(*) AS n FROM reviews r JOIN orders o ON o.id=r.order_id
    WHERE o.listing_registry=? AND r.moderation='approved' GROUP BY o.owner,o.agent""",
            (orders.REGISTRY,),
        ).fetchall()
    }
    for item in items:
        score = scores.get((item["owner"], item["agent"]))
        item.update(
            verified=item["owner"] in verified,
            rating=round(float(score["score"]), 2) if score else None,
            reviews=score["n"] if score else 0,
            seconds=216 if item["template"] == "pdf" else 12,
        )
    return items


@router.get("/search")
def search(
    q: str = Query("", max_length=150),
    category: str = "",
    file: str = "",
    minimum: int = Query(0, ge=0),
    maximum: int = Query(10**19, ge=0),
    availability: Literal["all", "available", "paused"] = "all",
    sort: Literal["name", "price", "rating"] = "name",
    offset: int = Query(0, ge=0),
    limit: int = Query(12, ge=1, le=50),
):
    with database(orders.DB) as db:
        if not orders.REGISTRY:
            catalog.seed(db)
        items = enrich(db, catalog.listings(db))

    def keep(i):
        fmt = {"pdf": ["pdf"], "csv": ["csv", "xlsx"]}.get(i["template"], ["txt"])
        return (
            (not file or file.lower() in fmt)
            and (not category or category == i["category"])
            and minimum <= int(i["amount"]) <= maximum
            and (availability == "all" or i["active"] == (availability == "available"))
            and q.strip().casefold()
            in " ".join(
                i[k] for k in ("name", "description", "category", "owner")
            ).casefold()
        )

    def key(i):
        return (
            {
                "name": i["name"].casefold(),
                "price": int(i["amount"]),
                "rating": -(i["rating"] or 0),
            }[sort],
            i["owner"],
            i["agent"],
        )

    found = sorted(filter(keep, items), key=key)
    return {"items": found[offset : offset + limit], "total": len(found)}


@router.get("/me")
def me(request: Request):
    wallet = orders.identity(request)
    with database(orders.DB) as db:
        favorites = [
            r["publisher"] + "-" + str(r["agent"])
            for r in db.execute(
                "SELECT * FROM favorites WHERE wallet=? AND registry=?",
                (wallet, orders.REGISTRY),
            ).fetchall()
        ]
        events = [
            dict(r)
            for r in db.execute(
                """SELECT order_id,event,created,seen FROM alerts WHERE wallet=? ORDER BY seen,created DESC,order_id,event LIMIT 100""",
                (wallet,),
            ).fetchall()
        ]
        enabled = bool(
            db.execute(
                "SELECT 1 FROM email_settings WHERE wallet=? AND verified=1 AND enabled=1",
                (wallet,),
            ).fetchone()
        )
        return dict(favorites=favorites, events=events, email=enabled)


class Favorite(BaseModel):
    publisher: str
    agent: int
    selected: bool


@router.post("/favorite")
def favorite(request: Request, body: Favorite):
    wallet = orders.identity(request, True)
    key = (wallet, orders.REGISTRY, body.publisher, body.agent)
    with database(orders.DB) as db:
        if body.selected:
            if not catalog.listings(db, body.publisher, body.agent):
                raise HTTPException(404, "Listing unavailable.")
            db.execute(
                "INSERT INTO favorites VALUES (?,?,?,?) ON CONFLICT DO NOTHING", key
            )
        else:
            db.execute(
                "DELETE FROM favorites WHERE wallet=? AND registry=? AND publisher=? AND agent=?",
                key,
            )


@router.post("/read")
def read(request: Request):
    wallet = orders.identity(request, True)
    with database(orders.DB) as db:
        db.execute("UPDATE alerts SET seen=1 WHERE wallet=?", (wallet,))


class Email(BaseModel):
    action: Literal["request", "verify", "disable"]
    value: str = Field("", max_length=254)


@router.post("/email")
def email(request: Request, body: Email):
    wallet = orders.identity(request, True)
    with database(orders.DB) as db:
        alerts.configure(db, wallet, body.action, body.value)


class Review(BaseModel):
    order_id: str
    stars: int = Field(ge=1, le=5)
    body: str = Field(min_length=1, max_length=1000)
    revision: int = Field(0, ge=0)


@router.post("/review")
def review(request: Request, body: Review):
    wallet = orders.identity(request, True)
    with database(orders.DB) as db, transaction(db):
        row = orders.owned(db, body.order_id, wallet)
        if (
            row["owner"] == wallet
            or row["payment"] != "Released"
            or row["execution"] != "Ready"
            or not db.execute(
                "SELECT 1 FROM escrow_transfers WHERE order_id=? AND kind='released' AND stroops=?",
                (body.order_id, row["amount"]),
            ).fetchone()
        ):
            raise HTTPException(
                403, "A completed purchase with verified release is required."
            )
        reserve(db, "review:" + wallet, 60, 10)
        current = db.execute(
            "SELECT * FROM reviews WHERE order_id=?", (body.order_id,)
        ).fetchone()
        if current and current["body"] == body.body and current["stars"] == body.stars:
            return dict(revision=current["revision"])
        if not current and body.revision:
            raise HTTPException(409, "Review changed.")
        r = db.execute(
            """INSERT INTO reviews VALUES (?,?,1,?,?,'pending')
            ON CONFLICT(order_id) DO UPDATE SET stars=excluded.stars,body=excluded.body,revision=reviews.revision+1,moderation='pending'
            WHERE reviews.revision=? RETURNING review_id,revision""",
            (
                body.order_id,
                secrets.token_hex(16),
                body.stars,
                body.body,
                body.revision,
            ),
        ).fetchone()
        if not r:
            raise HTTPException(409, "Refresh before editing this review.")
        db.execute(
            "INSERT INTO review_history VALUES (?,?,?,?,?)",
            (r["review_id"], r["revision"], body.stars, body.body, int(time.time())),
        )
        return dict(revision=r["revision"])


@router.get("/review/{nonce}")
def own_review(request: Request, nonce: str):
    wallet = orders.identity(request)
    with database(orders.DB) as db:
        orders.owned(db, nonce, wallet)
        row = db.execute(
            "SELECT revision,stars,body,moderation FROM reviews WHERE order_id=?",
            (nonce,),
        ).fetchone()
        return dict(row) if row else None


@router.get("/reviews")
def reviews(publisher: str, agent: int):
    with database(orders.DB) as db:
        return [
            dict(r)
            for r in db.execute(
                """SELECT review_id,stars,body FROM reviews r JOIN orders o ON o.id=r.order_id
        WHERE o.listing_registry=? AND o.owner=? AND o.agent=? AND moderation='approved' ORDER BY review_id LIMIT 100""",
                (orders.REGISTRY, publisher, agent),
            ).fetchall()
        ]
