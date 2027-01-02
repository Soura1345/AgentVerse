"""Owner-scoped discovery, immutable revisions and fixed execution templates."""

import json
import os
from typing import Annotated, Literal

from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile
from pydantic import BaseModel, ConfigDict, Field
from stellar_sdk import scval

from app import orders, templates, uploads
from app.storage import database, transaction

router = APIRouter(prefix="/studio")
TEMPLATES = {"csv": ("text/csv", 1), "pdf": ("application/pdf", 1)}


TEMPLATES.update({k: ("text/plain", 1) for k in templates.TEXT})


def enabled(template):
    return template not in templates.TEXT or template in os.getenv(
        "RELEASED_TEMPLATES", ""
    ).split(",")


class Draft(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, strict=True)
    agent: int = Field(ge=1, le=4294967295)
    name: str = Field(min_length=1, max_length=64)
    amount: str = Field(pattern=r"^[1-9][0-9]{0,18}$")
    active: bool
    description: str = Field(min_length=1, max_length=500)
    category: Literal["Documents", "Analytics", "Research"]
    template: Literal["pdf", "csv", "resume", "code", "research"]
    sample: str = Field(min_length=1, max_length=1000)
    visibility: Literal["public", "private"] = "public"
    max_items: int = Field(ge=1, le=10000)

    def checked(self):
        if len(self.name.encode()) > 64 or (
            self.template == "pdf" and self.max_items > 25
        ):
            raise HTTPException(422, "Limit names to 64 bytes and PDFs to 25 pages.")
        return self


def scope(owner, agent):
    return (
        "testnet" if orders.REGISTRY else "simulated",
        orders.REGISTRY,
        owner,
        agent,
    )


KEY = "network=? AND registry=? AND publisher=? AND listing_id=?"


def save(db, owner, draft):
    db.execute(
        """INSERT INTO agents (network,registry,publisher,listing_id,draft)
        VALUES (?,?,?,?,?) ON CONFLICT(network,registry,publisher,listing_id)
        DO UPDATE SET draft=excluded.draft""",
        (*scope(owner, draft.agent), draft.checked().model_dump_json()),
    )


def chain(owner, agent):
    return orders.ledger(
        scval.to_vec([scval.to_address(owner), scval.to_uint32(agent)])
    )


def agrees(draft, value):
    return bool(
        value
        and value["name"] == draft.name
        and value["active"] == draft.active
        and str(value["price_stroops"]) == draft.amount
    )


def index(db, owner, draft, approved=False):
    key = scope(owner, draft.agent)
    if orders.REGISTRY and not agrees(draft, chain(owner, draft.agent)):
        raise HTTPException(
            409, "Confirm the exact listing on Testnet before indexing."
        )
    with transaction(db):
        # Serialize concurrent publishes for the same owner and listing.
        db.execute("UPDATE agents SET live_version=live_version WHERE " + KEY, key)
        row = db.execute("SELECT * FROM agents WHERE " + KEY, key).fetchone()
        if (
            not row
            or row["draft"] == "null"
            or Draft.model_validate_json(row["draft"]) != draft
        ):
            raise HTTPException(409, "Save this draft before publishing.")
        revision = row["live_version"] + 1
        metadata = draft.model_dump_json()
        if row["live_version"]:
            prev = db.execute(
                "SELECT metadata,moderation FROM agent_versions WHERE "
                + KEY
                + " AND revision=?",
                (*key, revision - 1),
            ).fetchone()
            if prev["metadata"] == metadata and (
                not approved or prev["moderation"] == "approved"
            ):
                db.execute(
                    "UPDATE agents SET discoverable=? WHERE " + KEY,
                    (
                        int(
                            draft.active
                            and draft.visibility == "public"
                            and prev["moderation"] == "approved"
                        ),
                        *key,
                    ),
                )
                return prev["moderation"]
        moderation = "approved" if approved else "pending"
        db.execute(
            "INSERT INTO agent_versions VALUES (?,?,?,?,?,?,?)",
            (*key, revision, metadata, moderation),
        )
        visible = int(approved and draft.active and draft.visibility == "public")
        if not db.execute(
            "UPDATE agents SET live_version=?, discoverable=? WHERE "
            + KEY
            + " AND live_version=? AND draft=?",
            (revision, visible, *key, revision - 1, row["draft"]),
        ).rowcount:
            raise HTTPException(409, "Draft changed. Refresh before publishing.")
        return moderation


def seed(db):
    for agent, template, name, price, description, category, sample, limit in (
        (
            2,
            "csv",
            "DataMind AI",
            "100000000",
            "Profile CSV ranges, averages and missing values.",
            "Analytics",
            "Units · min 80 · mean 100 · max 120",
            10000,
        ),
        (
            3,
            "pdf",
            "Document AI",
            "30000000",
            "Summarize a PDF or ask a question with page references.",
            "Documents",
            "The report covers the second quarter [p. 2].",
            25,
        ),
    ):
        owner = orders.PUBLISHER
        if db.execute(
            "SELECT 1 FROM agents WHERE " + KEY, scope(owner, agent)
        ).fetchone():
            continue
        value = (
            chain(owner, agent)
            if orders.REGISTRY
            else {"name": name, "price_stroops": price, "active": True}
        )
        if not value:
            continue
        draft = Draft(
            agent=agent,
            name=value["name"],
            amount=str(value["price_stroops"]),
            active=value["active"],
            description=description,
            category=category,
            template=template,
            sample=sample,
            max_items=limit,
        )
        save(db, owner, draft)
        index(db, owner, draft, True)


def listings(db, owner=None, agent=None):
    query = """SELECT a.publisher,a.live_version,a.restriction,v.metadata FROM agents a
        JOIN agent_versions v USING(network,registry,publisher,listing_id)
        WHERE network=? AND registry=? AND v.revision=a.live_version
        AND a.restriction!='hidden' AND a.discoverable=1 AND v.moderation='approved'"""
    args = scope("", 0)[:2]
    if owner is not None:
        query += " AND publisher=? AND listing_id=?"
        args += (owner, agent)
    rows = db.execute(query + " ORDER BY publisher,listing_id DESC", args).fetchall()
    return [
        dict(
            **{
                **json.loads(r["metadata"]),
                "active": r["restriction"] == "open"
                and json.loads(r["metadata"])["active"],
            },
            registry=orders.REGISTRY,
            owner=r["publisher"],
            revision=r["live_version"],
            escrow=orders.ESCROW_V2 or orders.REGISTRY,
            input_type=TEMPLATES[json.loads(r["metadata"])["template"]][0],
        )
        for r in rows
        if enabled(json.loads(r["metadata"])["template"])
    ]


def quote(db, owner, agent, amount, revision):
    items = listings(db, owner, agent)
    if (
        items
        and items[0]["active"]
        and items[0]["amount"] == amount
        and items[0]["revision"] == revision
    ):
        item = items[0]
        if not orders.REGISTRY or agrees(
            Draft(**{k: item[k] for k in Draft.model_fields}), chain(owner, agent)
        ):
            return item
    raise HTTPException(409, "Listing changed. Refresh the marketplace.")


def validate(file, template, limit):
    if template in templates.TEXT:
        if (
            not (file.filename or "").lower().endswith(".txt")
            or len(file.filename) > 150
            or any(c in file.filename for c in "/\\\r\n")
        ):
            raise HTTPException(422, "Choose a plain .txt file.")
        data = file.file.read(65537)
        text = templates.validate(data, template)
        if len(text.splitlines()) > limit:
            raise HTTPException(422, "Too many lines.")
        return data, None
    data, result = uploads.validate(file, template)
    count = len(result["pages"]) if template == "pdf" else result["rows"]
    if count > limit:
        raise HTTPException(422, f"This listing accepts at most {limit} pages or rows.")
    return data, result


@router.get("/agents")
def workspace(request: Request):
    owner = orders.identity(request)
    with database(orders.DB) as db:
        rows = db.execute(
            """SELECT a.listing_id,a.draft,a.live_version,a.restriction,
                      a.discoverable,v.metadata,v.moderation
               FROM agents a LEFT JOIN agent_versions v
                 ON a.network=v.network AND a.registry=v.registry
                AND a.publisher=v.publisher AND a.listing_id=v.listing_id
                AND v.revision=a.live_version
               WHERE a.network='testnet' AND a.registry=? AND a.publisher=?
                 AND (a.draft <> 'null' OR a.live_version > 0)
               ORDER BY a.listing_id DESC""",
            (orders.REGISTRY, owner),
        ).fetchall()
    items = []
    for row in rows:
        draft = json.loads(row["draft"])
        live = json.loads(row["metadata"]) if row["metadata"] else None
        items.append(
            {
                "agent": row["listing_id"],
                "draft": draft if draft != live else None,
                "live": live,
                "revision": row["live_version"],
                "moderation": row["moderation"],
                "restriction": row["restriction"],
                "listed": bool(
                    live
                    and row["discoverable"]
                    and row["restriction"] != "hidden"
                    and row["moderation"] == "approved"
                    and enabled(live["template"])
                ),
            }
        )
    return {"owner": owner, "items": items}


@router.get("/drafts")
def drafts(request: Request):
    owner = orders.identity(request)
    with database(orders.DB) as db:
        rows = db.execute(
            "SELECT draft FROM agents WHERE registry=? AND publisher=? AND network='testnet' AND draft <> 'null'",
            (orders.REGISTRY, owner),
        ).fetchall()
        return [json.loads(row["draft"]) for row in rows]


@router.post("/drafts")
def edit(draft: Draft, request: Request, create: bool = False, publisher: str = ""):
    owner = orders.identity(request, True)
    if publisher and publisher != owner:
        raise HTTPException(409, "Wallet changed. Reload the studio.")
    with database(orders.DB) as db:
        if create:
            inserted = db.execute(
                """INSERT INTO agents (network,registry,publisher,listing_id,draft)
                   VALUES (?,?,?,?,?) ON CONFLICT(network,registry,publisher,listing_id)
                   DO UPDATE SET draft=excluded.draft
                   WHERE agents.live_version=0 AND agents.draft='null'""",
                (*scope(owner, draft.agent), draft.checked().model_dump_json()),
            )
            if not inserted.rowcount:
                raise HTTPException(409, "Listing ID already used. Choose another ID.")
        else:
            save(db, owner, draft)
    return draft


@router.delete("/drafts")
def delete_draft(agent: int, publisher: str, request: Request):
    owner = orders.identity(request, True)
    if publisher != owner:
        raise HTTPException(409, "Wallet changed. Reload the studio.")
    if not 1 <= agent <= 4294967295:
        raise HTTPException(422, "Invalid listing ID.")
    # The non-null draft column shares its row with publication and moderation
    # state. JSON null clears only the working copy, including its contents.
    with database(orders.DB) as db:
        result = db.execute(
            "UPDATE agents SET draft='null' WHERE " + KEY + " AND draft <> 'null'",
            scope(owner, agent),
        )
        if not result.rowcount:
            raise HTTPException(404, "Draft no longer exists.")
    return {"deleted": agent}


@router.post("/preview")
def preview(
    request: Request,
    template: Annotated[Literal["csv", "pdf", "resume", "code", "research"], Form()],
    max_items: Annotated[int, Form(ge=1, le=10000)],
    file: Annotated[UploadFile, File()],
):
    owner = orders.identity(request, True)
    with database(orders.DB) as db:
        uploads.budget(db, request, owner)
    data, result = validate(file, template, max_items)
    # Text is already bounded and validated. Research only reads fixed RFCs
    # and matches the query locally, without launching a parser subprocess.
    if template in templates.TEXT:
        return {"preview": templates.run(data, template, preview=True)["text"][:1000]}
    return {
        "preview": (result["pages"][0] if template == "pdf" else result["text"])[:1000]
    }


@router.post("/publish")
def publish(draft: Draft, request: Request):
    owner = orders.identity(request, True)
    with database(orders.DB) as db:
        return {
            "moderation": index(
                db,
                owner,
                draft.checked(),
                owner in os.getenv("APPROVED_CREATORS", "").split(","),
            )
        }
