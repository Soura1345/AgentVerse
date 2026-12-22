"""A support role can record a decision but cannot sign an escrow transaction."""

import os, secrets, time
from typing import Literal
from fastapi import APIRouter, Request, HTTPException
from pydantic import BaseModel, Field
from app import orders, catalog
from app.storage import database, transaction, reserve

router = APIRouter(prefix="/community")


def role_for(actor):
    mod = actor in os.getenv("MODERATOR_ACCOUNTS", "").split(",")
    disputes = actor in os.getenv("DISPUTE_ACCOUNTS", "").split(",")
    if mod == disputes or actor in os.getenv("SIGNING_ACCOUNTS", "").split(","):
        raise HTTPException(403, "Separate staff credentials required.")
    return "moderation" if mod else "disputes"


def audit(db, actor, role, action, target, note):
    db.execute(
        "INSERT INTO support_audit VALUES (?,?,?,?,?,?,?,?)",
        (
            secrets.token_hex(16),
            orders.REGISTRY,
            actor,
            role,
            action,
            target,
            note,
            int(time.time()),
        ),
    )


def key(target):
    try:
        publisher, number = target.split("-")
        if not number.isascii() or not number.isdigit() or not 0 < int(number) < 2**32:
            raise ValueError
        return catalog.scope(publisher, int(number))
    except ValueError:
        raise HTTPException(422, "Use publisher-ID.") from None


def require(row):
    if not row:
        raise HTTPException(404, "Target unavailable.")
    return row


class Report(BaseModel):
    kind: Literal["listing", "review", "order"]
    target: str = Field(max_length=100)
    reason: str = Field(min_length=3, max_length=1500)
    evidence: str = Field(
        "",
        pattern=r"^[a-zA-Z0-9_-]{0,100}$",
        description="Optional private support reference",
    )


@router.post("/report")
def report(request: Request, body: Report):
    actor = orders.identity(request, True)
    with database(orders.DB) as db:
        reserve(db, "reports:" + actor, 3600, 10)
        if body.kind == "listing":
            require(
                db.execute(
                    "SELECT 1 FROM agents WHERE " + catalog.KEY + " AND live_version>0",
                    key(body.target),
                ).fetchone()
            )
        elif body.kind == "review":
            require(
                db.execute(
                    """SELECT 1 FROM reviews r JOIN orders o ON r.order_id=o.id
             WHERE o.listing_registry=? AND review_id=? AND moderation='approved'""",
                    (orders.REGISTRY, body.target),
                ).fetchone()
            )
        else:
            order = orders.owned(db, body.target, actor)
            require(order["listing_registry"] == orders.REGISTRY)
        token = secrets.token_hex(16)
        db.execute(
            "INSERT INTO reports VALUES (?,?,?,?,?,?,?,?,'open','','')",
            (
                token,
                orders.REGISTRY,
                body.kind,
                body.target,
                actor,
                body.reason,
                body.evidence,
                int(time.time()),
            ),
        )
        return {"id": token}


@router.get("/reports")
def own(request: Request):
    actor = orders.identity(request)
    with database(orders.DB) as db:
        return [
            dict(r)
            for r in db.execute(
                """SELECT id,kind,target,state,response,reason FROM reports WHERE registry=? AND reporter=? ORDER BY created DESC""",
                (orders.REGISTRY, actor),
            ).fetchall()
        ]


class Appeal(BaseModel):
    id: str
    note: str = Field(min_length=3, max_length=1500)


@router.post("/appeal")
def appeal(request: Request, body: Appeal):
    actor = orders.identity(request, True)
    with database(orders.DB) as db, transaction(db):
        require(
            db.execute(
                """UPDATE reports SET state='appealed',appeal=? WHERE id=? AND registry=? AND reporter=? AND state='answered' AND appeal=''""",
                (body.note, body.id, orders.REGISTRY, actor),
            ).rowcount
        )
        audit(db, actor, "reporter", "appeal", body.id, body.note)


@router.get("/queue")
def queue(request: Request):
    role = role_for(orders.identity(request))
    with database(orders.DB) as db:

        def rows(sql, *args):
            return [
                dict(r) for r in db.execute(sql, (orders.REGISTRY, *args)).fetchall()
            ]

        reports = rows(
            """SELECT * FROM reports WHERE registry=? AND (kind='order')=? ORDER BY created DESC""",
            role == "disputes",
        )
        actions = rows(
            "SELECT actor,action,target,note,created FROM support_audit WHERE registry=? AND role=? ORDER BY created DESC LIMIT 100",
            role,
        )
        if role == "disputes":
            return dict(role=role, reports=reports, actions=actions)
        reviews = rows(
            """SELECT r.review_id,r.revision,r.stars,r.body,r.moderation FROM reviews r JOIN orders o ON o.id=r.order_id WHERE o.listing_registry=? ORDER BY r.review_id"""
        )
        listings = rows("""SELECT a.publisher,a.listing_id,a.restriction,a.live_version,v.metadata,c.approved FROM agents a JOIN agent_versions v USING(network,registry,publisher,listing_id)
        LEFT JOIN creator_checks c ON c.registry=a.registry AND c.publisher=a.publisher
        WHERE a.registry=? AND a.network='testnet' AND a.live_version=v.revision""")
        return dict(
            role=role,
            reports=reports,
            reviews=reviews,
            listings=listings,
            actions=actions,
        )


class Action(BaseModel):
    action: Literal[
        "answer", "hide", "pause", "restore", "approve", "reject", "verify", "revoke"
    ]
    target: str = Field(max_length=100)
    revision: int = 0
    note: str = Field(min_length=3, max_length=1500)


@router.post("/action")
def act(request: Request, body: Action):
    actor = orders.identity(request, True)
    role = role_for(actor)
    action, target = body.action, body.target
    with database(orders.DB) as db, transaction(db):
        if action == "answer":
            require(
                db.execute(
                    """UPDATE reports SET state=CASE WHEN state='appealed' THEN 'closed' ELSE 'answered' END,response=?
                WHERE registry=? AND id=? AND (kind='order')=? AND state IN ('open','appealed')""",
                    (body.note, orders.REGISTRY, target, role == "disputes"),
                ).rowcount
            )
        elif role != "moderation":
            raise HTTPException(403, "Moderator role required.")
        elif action in ("approve", "reject"):
            require(
                db.execute(
                    """UPDATE reviews SET moderation=? WHERE review_id=? AND revision=? AND order_id IN
            (SELECT id FROM orders WHERE listing_registry=? AND buyer!=? AND owner!=?)""",
                    (
                        "approved" if action == "approve" else "rejected",
                        target,
                        body.revision,
                        orders.REGISTRY,
                        actor,
                        actor,
                    ),
                ).rowcount
            )
        else:
            scope = key(target)
            if actor == scope[2]:
                raise HTTPException(403, "Independent review required.")
            require(
                db.execute(
                    "SELECT 1 FROM agents WHERE "
                    + catalog.KEY
                    + " AND live_version=? AND live_version>0",
                    (*scope, body.revision),
                ).fetchone()
            )
            if action in ("verify", "revoke"):
                if action == "verify":
                    item = require(catalog.listings(db, scope[2], scope[3]))[0]
                    if not item["active"] or not catalog.agrees(
                        catalog.Draft(
                            **{k: item[k] for k in catalog.Draft.model_fields}
                        ),
                        catalog.chain(scope[2], scope[3]),
                    ):
                        raise HTTPException(409, "Recheck signed publication.")
                db.execute(
                    """INSERT INTO creator_checks VALUES (?,?,?,?,?) ON CONFLICT(registry,publisher)
                    DO UPDATE SET approved=excluded.approved,actor=excluded.actor,changed=excluded.changed""",
                    (
                        orders.REGISTRY,
                        scope[2],
                        int(action == "verify"),
                        actor,
                        int(time.time()),
                    ),
                )
            else:
                require(
                    db.execute(
                        "UPDATE agents SET restriction=? WHERE "
                        + catalog.KEY
                        + " AND live_version=?",
                        (
                            {"hide": "hidden", "pause": "paused", "restore": "open"}[
                                action
                            ],
                            *scope,
                            body.revision,
                        ),
                    ).rowcount
                )
        audit(db, actor, role, action, target, body.note)
    return {"saved": True}
