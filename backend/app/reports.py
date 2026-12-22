"""Buyer-only re-upload, with document order fixed at purchase time."""

import hashlib, json, re, time
from fastapi import APIRouter, Request, UploadFile, File, Form, HTTPException
from app import uploads, document_agent
from app.storage import database, reserve

router = APIRouter(prefix="/orders")


def digest(data):
    return hashlib.sha256(data).hexdigest()


def answer(parts, question):
    refs = []
    pages = []
    uncertain = []
    for i, part in enumerate(parts, 1):
        for n, text in enumerate(part["pages"], 1):
            pages.append(text)
            refs.append(f"[D{i} p. {n}]")
            if text.startswith("[Uncertain OCR]"):
                uncertain.append(refs[-1])
    text = document_agent.generate(dict(pages=pages, question=question))["answer"]
    if "[D" in text:
        raise HTTPException(502, "Unexpected document reference. Retry this task.")
    text = re.sub(r"\[p\. (\d+)\]", lambda m: refs[int(m[1]) - 1], text)
    return (
        "Uncertain OCR · " + ", ".join(uncertain) + "\n" if uncertain else ""
    ) + text


@router.post("/{nonce}/tools")
def tools(
    nonce: str,
    request: Request,
    file: UploadFile = File(),
    doc: int = Form(1, ge=1, le=3),
    page: int = Form(1, ge=1, le=25),
    question: str = Form("", max_length=1000),
    confirm: bool = Form(False),
):
    from app import orders

    buyer = orders.identity(request, True)
    with database(orders.DB) as db:
        row = orders.owned(db, nonce, buyer)
        uploads.budget(db, request, buyer)
        if not row["answer"] or row["result_expires"] <= time.time():
            raise HTTPException(404, "Result unavailable.")
        meta = json.loads(row["parameters"]).get("parts", [])
        data = file.file.read(uploads.LIMIT + 1)
        if doc > len(meta) or digest(data) != meta[doc - 1]["hash"]:
            raise HTTPException(422, "Re-upload the matching original file.")
        if row["template"] == "csv" and confirm:
            return {"csv": uploads.parse(data, "clean")}
        if row["template"] != "pdf" or page > meta[doc - 1]["count"]:
            raise HTTPException(422, "Check page or cleaning confirmation.")
        if not question.strip():
            return {"png": uploads.parse(data, f"render:{page - 1}")}
        reserve(db, "model:" + buyer, 86400, 8)
        reserve(db, "documents", 86400, 25)
    result = answer([uploads.parse(data, "pdf")], question)
    return {"answer": result.replace("[D1 ", f"[D{doc} ")}
