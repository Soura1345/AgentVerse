"""Single-use parser process. It receives file bytes and no application credentials."""

import json
import logging
import sys
from io import BytesIO
from pathlib import Path

if sys.platform != "win32":
    import resource

    def cap(resource_id, soft, hard):
        current = resource.getrlimit(resource_id)
        limits = tuple(
            target if existing == resource.RLIM_INFINITY else min(existing, target)
            for existing, target in zip(current, (soft, hard))
        )
        resource.setrlimit(resource_id, limits)

    cap(resource.RLIMIT_CPU, 8, 9)
    limit = 384 * 1024**2
    if sys.platform == "linux":
        cap(resource.RLIMIT_AS, limit, limit)
    elif sys.platform == "darwin":
        import os
        import threading
        import time

        def watch_memory():
            while resource.getrusage(resource.RUSAGE_SELF).ru_maxrss < limit:
                time.sleep(0.02)
            os._exit(1)

        threading.Thread(target=watch_memory, daemon=True).start()

# Only the parent supplies this path. Uploaded data arrives separately on stdin.
if __name__ == "__main__" and len(sys.argv) == 3:
    sys.path.append(sys.argv[2])

from fastapi import HTTPException
from pypdf import PdfReader

sys.path.insert(0, str(Path(__file__).parent))
from csv_agent import analyze_csv

logging.disable(logging.CRITICAL)


def render(data, index):
    import pypdfium2

    with pypdfium2.PdfDocument(data) as pdf:
        page = pdf[index]
        w, h = page.get_size()
        if min(w, h) < 1 or max(w, h) > 10000:
            raise ValueError
        buf = BytesIO()
        page.render(scale=min(2, 1600 / max(w, h))).to_pil().save(buf, format="PNG")
        return buf.getvalue()


def ocr(data, index):
    import subprocess, shutil

    engine = shutil.which("tesseract", path="/opt/homebrew/bin:/usr/bin:/usr/local/bin")
    if not engine:
        raise HTTPException(422, "OCR unavailable on this host.")
    try:
        result = subprocess.run(
            [engine, "stdin", "stdout", "-l", "eng"],
            input=render(data, index),
            capture_output=True,
            timeout=3,
            check=True,
            env={"OMP_THREAD_LIMIT": "1"},
        )
        text = result.stdout.decode().strip()
        return "[Uncertain OCR] " + text if text else ""
    except subprocess.SubprocessError:
        raise HTTPException(422, "OCR exceeded its time budget.") from None


def extract(job):
    data = job["pdf"]
    if not data.startswith(b"%PDF-"):
        raise HTTPException(400, "Choose a PDF file.")
    try:
        reader = PdfReader(BytesIO(data))
        if reader.is_encrypted:
            raise HTTPException(422, "Use an unencrypted PDF.")
        if len(reader.pages) > 25:
            raise HTTPException(413, "Use a PDF of up to 25 pages.")
        pages = []
        scans = 0
        for i, page in enumerate(reader.pages):
            text = (page.extract_text() or "").strip()
            if not text:
                scans += 1
                if scans > 3:
                    raise HTTPException(413, "Use at most three scanned pages.")
                text = ocr(data, i)
            pages.append(text)
            if sum(map(len, pages)) > 50000:
                raise HTTPException(413, "Use a shorter PDF (50,000 characters max).")
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(400, "Could not read PDF.") from None
    if not any(pages):
        raise HTTPException(422, "No readable text found.")
    return {"pages": pages, "scans": scans}


if __name__ == "__main__":
    data = sys.stdin.buffer.read()
    try:
        kind = sys.argv[1]
        if kind.startswith("render:"):
            import base64

            result = base64.b64encode(render(data, int(kind.split(":")[1]))).decode()
        elif kind in ("resume", "code", "research"):
            import templates

            result = templates.run(data, kind)
        elif kind == "pdf":
            result = extract({"pdf": data})
        else:
            result = analyze_csv(data, clean=kind == "clean")
        print(json.dumps({"result": result}))
    except HTTPException as exc:
        print(json.dumps({"error": exc.detail, "code": exc.status_code}))
