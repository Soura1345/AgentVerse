"""Bounded, synchronous pipelines. Only definitions and run metrics are persisted."""

import base64
import hashlib
import json
import os
import re
import secrets
import time
from collections import Counter
from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field, StrictBool, model_validator

from app import csv_agent, document_agent, operations, orders, uploads
from app.storage import database, reserve, transaction

router = APIRouter()
Step = Literal["csv", "pdf", "summary", "keywords", "gemini", "report"]
DAILY = 40
EXAMPLES = {
    "csv": "month,units,returns\nJan,80,2\nFeb,120,4\nMar,160,3",
    "text": "The library opened a weekend reading room in March. Visitor numbers rose by 25 percent. The reading room now serves 120 visitors each Saturday. The team plans to add a second room in June. Funding depends on the next council vote.",
}


def owner(request):
    orders.check_mode()
    if orders.REGISTRY:
        return orders.identity(request, request.method != "GET")
    # Local demo browsers get separate workspaces. Never accept this key as a wallet.
    key = request.headers.get("X-AV-Demo", "")
    if not re.fullmatch("[a-f0-9]{64}", key):
        raise HTTPException(401, "A demo browser key is required.")
    return "demo:" + hashlib.sha256(key.encode()).hexdigest()


def model_enabled():
    return bool(
        orders.REGISTRY
        and os.getenv("LAB_GEMINI") == "1"
        and os.getenv("GEMINI_API_KEY")
    )


class Plan(BaseModel, extra="forbid"):
    steps: list[Step] = Field(min_length=1, max_length=5)

    @model_validator(mode="after")
    def compatible(self):
        if (
            len(set(self.steps)) != len(self.steps)
            or set(self.steps[1:]) & {"csv", "pdf"}
            or "report" in self.steps[:-1]
        ):
            raise ValueError("Use unique steps, input readers first and report last.")
        return self


class Definition(Plan):
    name: str = Field(min_length=1, max_length=64, pattern=r"^[^\x00-\x1f]+$")
    revision: int = Field(default=0, ge=0)


class Input(BaseModel, extra="forbid"):
    run_id: str = Field(pattern="^[a-f0-9]{32}$")
    text: str = Field(min_length=1, max_length=1400000)
    question: str = Field(default="", max_length=400)
    consent: StrictBool = False
    revision: int = Field(default=0, ge=0)


class Trial(Input):
    agent: Step


def definition(row):
    if not row:
        raise HTTPException(404, "Workflow unavailable.")
    return {**dict(row), "steps": json.loads(row["steps"])}


def find(db, user, key):
    return definition(
        db.execute(
            "SELECT id,name,steps,revision,changed FROM workflows WHERE id=? AND owner=?",
            (key, user),
        ).fetchone()
    )


@router.get("/workflows")
def workflows(request: Request):
    user = owner(request)
    with database(orders.DB) as db:
        rows = db.execute(
            "SELECT id,name,steps,revision,changed FROM workflows WHERE owner=? ORDER BY changed DESC,id",
            (user,),
        ).fetchall()
        return [definition(r) for r in rows]


@router.get("/workflows/{key}")
def get(request: Request, key: str):
    user = owner(request)
    with database(orders.DB) as db:
        return find(db, user, key)


@router.post("/workflows")
def create(request: Request, body: Definition):
    user = owner(request)
    key = secrets.token_hex(16)
    with database(orders.DB) as db, transaction(db):
        reserve(db, "lab:definitions", 86400, 2000)
        if (
            not body.name.strip()
            or db.execute(
                "SELECT count(*) AS n FROM workflows WHERE owner=?", (user,)
            ).fetchone()["n"]
            >= 30
        ):
            raise HTTPException(422, "Use a name and keep up to 30 workflows.")
        db.execute(
            "INSERT INTO workflows VALUES (?,?,?,?,1,?)",
            (key, user, body.name.strip(), json.dumps(body.steps), int(time.time())),
        )
        return find(db, user, key)


@router.patch("/workflows/{key}")
def edit(request: Request, key: str, body: Definition):
    user = owner(request)
    if not body.name.strip():
        raise HTTPException(422, "Enter a workflow name.")
    with database(orders.DB) as db, transaction(db):
        find(db, user, key)
        if not db.execute(
            """UPDATE workflows SET name=?,steps=?,changed=?,revision=revision+1
            WHERE id=? AND owner=? AND revision=?""",
            (
                body.name.strip(),
                json.dumps(body.steps),
                int(time.time()),
                key,
                user,
                body.revision,
            ),
        ).rowcount:
            raise HTTPException(409, "Workflow changed. Reload it before saving.")
        return find(db, user, key)


@router.delete("/workflows/{key}")
def delete(request: Request, key: str):
    user = owner(request)
    with database(orders.DB) as db:
        if not db.execute(
            "DELETE FROM workflows WHERE id=? AND owner=?", (key, user)
        ).rowcount:
            raise HTTPException(404, "Workflow unavailable.")
    return {"deleted": True}


@router.get("/playground/examples")
def examples():
    return {"samples": EXAMPLES, "gemini": model_enabled(), "limit": DAILY}


def words(text):
    stop = {
        "the",
        "and",
        "for",
        "that",
        "with",
        "are",
        "from",
        "this",
        "was",
        "has",
        "have",
        "will",
        "its",
        "into",
        "not",
        "but",
        "you",
        "they",
    }
    return [w for w in re.findall(r"[^\W_]{3,}", text.casefold()) if w not in stop]


def transform(step, text, question, pages):
    if step == "gemini":
        return document_agent.generate(
            {"pages": pages or [text], "question": question}
        )["answer"]
    if step == "report":
        return "# Analysis report\n\n" + text.strip() + "\n"
    counts = Counter(words(text))
    if step == "keywords":
        if not counts:
            raise HTTPException(
                422, "Provide text containing words of at least three characters."
            )
        return "\n".join(f"{word} · {n}" for word, n in counts.most_common(10))
    lines = [s.strip() for s in re.split(r"(?<=[.!?])\s+|\n+", text) if s.strip()]
    ranked = sorted(
        range(len(lines)),
        key=lambda i: sum(counts[w] for w in set(words(lines[i]))),
        reverse=True,
    )
    return "\n".join("• " + lines[i] for i in sorted(ranked[:3]))


def execute(request, user, body, steps, key=None):
    if "gemini" in steps and (not body.consent or not model_enabled()):
        raise HTTPException(
            403,
            "Gemini requires an enabled server, signed-in wallet and explicit consent.",
        )
    if not body.text.strip() or "\x00" in body.text:
        raise HTTPException(422, "Supply a nonempty input.")
    if steps[0] == "pdf":
        try:
            data = base64.b64decode(body.text, validate=True)
        except ValueError:
            raise HTTPException(422, "Choose a PDF.") from None
        if len(data) > 1048576:
            raise HTTPException(413, "Playground PDFs are limited to 1 MiB.")
    else:
        data = body.text.encode()
        if len(data) > 32768:
            raise HTTPException(413, "Text and CSV input is limited to 32 KiB.")
    now = int(time.time())
    with database(orders.DB) as db, transaction(db):
        operations.sales(db)
        uploads.budget(db, request, user)
        reserve(db, "lab:global", 86400, 3000)
        reserve(db, "lab:user:" + user, 86400, DAILY)
        if "gemini" in steps:
            reserve(db, "lab:model", 86400, 50)
            reserve(db, "lab:model:" + user, 86400, 5)
        if not db.execute(
            """INSERT INTO lab_runs VALUES (?,?,?,?,?,'Running',0,?,?,?,0,0)
        ON CONFLICT(id) DO NOTHING""",
            (
                body.run_id,
                user,
                key,
                body.revision,
                json.dumps(steps),
                now,
                0,
                len(data),
            ),
        ).rowcount:
            raise HTTPException(409, "Run already submitted. Check history.")
    started = time.monotonic()
    outputs = []
    text = body.text
    pages = None
    state = "Failed"
    model_calls = 0
    try:
        for step in steps:
            if step == "pdf":
                pages = uploads.parse(data, "pdf")["pages"]
                text = "\n".join(f"[p. {i}] {page}" for i, page in enumerate(pages, 1))
            elif step == "csv":
                if data.startswith(b"PK"):
                    raise HTTPException(422, "Use a text CSV.")
                # Lab input is capped at 32 KiB and restricted to text above.
                # Avoid starting a separate file parser for plain CSV.
                report = csv_agent.analyze_csv(data)
                text = csv_agent.ask(
                    report, body.question if "gemini" not in steps else ""
                )
            else:
                if step == "gemini":
                    model_calls = 1
                text = transform(step, text, body.question, pages)
                pages = None
            outputs.append({"step": step, "text": text})
        state = "Completed"
    finally:
        elapsed = int(1000 * (time.monotonic() - started))
        with database(orders.DB) as db:
            db.execute(
                """UPDATE lab_runs SET state=?,completed=?,duration_ms=?,output_chars=?,model_calls=?
             WHERE id=? AND owner=?""",
                (
                    state,
                    len(outputs),
                    elapsed,
                    sum(len(o["text"]) for o in outputs),
                    model_calls,
                    body.run_id,
                    user,
                ),
            )
    return {"id": body.run_id, "outputs": outputs, "duration_ms": elapsed}


@router.post("/playground/run")
def trial(request: Request, body: Trial):
    return execute(request, owner(request), body, [body.agent])


@router.post("/workflows/{key}/run")
def run(request: Request, key: str, body: Input):
    user = owner(request)
    with database(orders.DB) as db:
        plan = find(db, user, key)
    if plan["revision"] != body.revision:
        raise HTTPException(409, "Reload the latest workflow before running.")
    return execute(request, user, body, plan["steps"], key)


def metrics(row):
    result = definition(row)
    result.pop("owner")
    if result["state"] == "Running" and result["started"] < time.time() - 600:
        result["state"] = "Interrupted"
    return result


@router.get("/workflow-runs")
def history(request: Request):
    user = owner(request)
    day = int(time.time()) // 86400 * 86400
    with database(orders.DB) as db:
        rows = db.execute(
            """SELECT * FROM lab_runs WHERE owner=? AND started>=? ORDER BY started DESC,id DESC LIMIT 50""",
            (user, int(time.time()) - 30 * 86400),
        ).fetchall()
        totals = db.execute(
            """SELECT count(*) AS runs,COALESCE(sum(model_calls),0) AS models,
        COALESCE(sum(input_bytes),0) AS bytes FROM lab_runs WHERE owner=? AND started>=?""",
            (user, day),
        ).fetchone()
    return {"items": [metrics(r) for r in rows], "usage": dict(totals), "limit": DAILY}


@router.get("/workflow-runs/{run_id}")
@router.get("/playground/runs/{run_id}")
def detail(request: Request, run_id: str):
    user = owner(request)
    with database(orders.DB) as db:
        row = db.execute(
            "SELECT * FROM lab_runs WHERE id=? AND owner=? AND started>=?",
            (run_id, user, int(time.time()) - 30 * 86400),
        ).fetchone()
    return metrics(row)
