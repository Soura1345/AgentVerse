"""Bounded request bodies and private file processing."""

import hashlib
import json
import logging
import subprocess
import sys
import time
from pathlib import Path

import fastapi
from fastapi import HTTPException
from fastapi.responses import JSONResponse

from app.storage import reserve

LIMIT = 4 * 1024 * 1024


class BodyLimit:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope["method"] not in ("POST", "PUT", "PATCH"):
            return await self.app(scope, receive, send)
        # Allow multipart framing. Each uploaded file is checked separately.
        cap = LIMIT + 65536
        body = bytearray()
        while True:
            message = await receive()
            if message["type"] == "http.disconnect":
                return
            body.extend(message["body"])
            if len(body) > cap:
                return await JSONResponse(
                    {"detail": "Choose a file up to 4 MiB."}, 413
                )(scope, receive, send)
            if not message.get("more_body"):
                break

        async def replay():
            nonlocal body
            if body is None:
                return await receive()
            chunk, body = bytes(body), None
            return {"type": "http.request", "body": chunk, "more_body": False}

        await self.app(scope, replay, send)


def parse(data, kind):
    if len(data) > LIMIT:
        raise HTTPException(413, "Choose a file up to 4 MiB.")
    try:
        result = subprocess.run(
            [
                sys.executable,
                "-I",
                str(Path(__file__).with_name("parse_file.py")),
                kind,
                # Isolated Python ignores PYTHONPATH, including bundled dependencies.
                str(Path(fastapi.__file__).resolve().parent.parent),
            ],
            input=data,
            capture_output=True,
            timeout=12,
            check=True,
            env={},
        )
        response = json.loads(result.stdout)
    except subprocess.TimeoutExpired:
        raise HTTPException(
            422, "File processing timed out. Try a smaller file or fewer pages."
        ) from None
    except (subprocess.SubprocessError, ValueError, OSError) as exc:
        # Do not log parser output, which can contain private document text.
        logging.getLogger(__name__).error(
            "Parser failure: %s, exit=%s",
            type(exc).__name__,
            getattr(exc, "returncode", None),
        )
        raise HTTPException(
            503, "The file reader is unavailable. Please retry shortly."
        ) from None
    if "error" in response:
        raise HTTPException(response["code"], response["error"])
    return response["result"]


def validate(file, kind):
    name = file.filename or ""
    if (
        len(name.encode()) > 200
        or any(ord(c) < 32 or c in "/\\" for c in name)
        or not name.lower().endswith((".csv", ".xlsx") if kind == "csv" else "." + kind)
    ):
        raise HTTPException(422, f"Choose a .{kind} file with a simple filename.")
    data = file.file.read(LIMIT + 1)
    if kind == "csv" and data.startswith(b"PK") != name.lower().endswith(".xlsx"):
        raise HTTPException(422, "File type mismatch.")
    return data, parse(data, kind)


def budget(db, request, wallet):
    peer = request.client.host if request.client else "local"
    # Only use a client IP supplied by the trusted ASGI server.
    reserve(db, "ip:" + hashlib.sha256(peer.encode()).hexdigest(), 60, 30)
    if wallet:
        reserve(db, "upload:" + wallet, 60, 10)


def cleanup(db, now=None):
    now = int(time.time()) if now is None else now
    db.execute(
        "UPDATE orders SET input=NULL, question='' WHERE upload_expires<=? AND input IS NOT NULL",
        (now,),
    )
    db.execute(
        "UPDATE orders SET filename='' WHERE filename_expires<=? AND filename!=''",
        (now,),
    )
    db.execute(
        "UPDATE orders SET answer='',structured=NULL,parameters='{}' WHERE result_expires<=? AND (answer!='' OR parameters!='{}')",
        (now,),
    )
    db.execute(
        "DELETE FROM order_limits WHERE scope LIKE ? AND bucket<?",
        (
            "ip:%",
            now // 60 - 1440,
        ),
    )
    db.execute(
        "DELETE FROM order_limits WHERE scope LIKE ? AND bucket<?",
        ("upload:%", now // 60 - 1440),
    )
    db.execute("DELETE FROM lab_runs WHERE started<?", (now - 30 * 86400,))
    db.execute(
        "DELETE FROM order_limits WHERE scope LIKE ? AND bucket<?",
        ("lab:%", now // 86400 - 30),
    )
    db.execute("DELETE FROM email_settings WHERE verified=0 AND expires<=?", (now,))
    db.execute("DELETE FROM download_grants WHERE expires_at<=?", (now,))
    db.execute("DELETE FROM auth_challenges WHERE expires_at<=?", (now,))
    db.execute("DELETE FROM auth_sessions WHERE expires_at<=?", (now,))
