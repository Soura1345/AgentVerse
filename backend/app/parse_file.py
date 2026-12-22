"""Single-use parser process. It receives file bytes and no application credentials."""

import json
import logging
import sys
from io import BytesIO
from pathlib import Path

if sys.platform != "win32":
    import resource

    resource.setrlimit(resource.RLIMIT_CPU, (8, 9))
    limit = 384 * 1024**2
    if sys.platform == "linux":
        resource.setrlimit(resource.RLIMIT_AS, (limit, limit))
    elif sys.platform == "darwin":
        import os
        import threading
        import time

        def watch_memory():
            while resource.getrusage(resource.RUSAGE_SELF).ru_maxrss < limit:
                time.sleep(0.02)
            os._exit(1)

        threading.Thread(target=watch_memory, daemon=True).start()

from fastapi import HTTPException
from pypdf import PdfReader

sys.path.insert(0, str(Path(__file__).parent))
from csv_agent import analyze_csv

logging.disable(logging.CRITICAL)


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
        for page in reader.pages:
            pages.append((page.extract_text() or "").strip())
            if sum(map(len, pages)) > 50000:
                raise HTTPException(413, "Use a shorter PDF (50,000 characters max).")
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(400, "Could not read PDF.") from None
    if not any(pages):
        raise HTTPException(422, "No text found. Scanned PDFs need OCR.")
    return {"pages": pages}


if __name__ == "__main__":
    data = sys.stdin.buffer.read()
    try:
        result = extract({"pdf": data}) if sys.argv[1] == "pdf" else analyze_csv(data)
        print(json.dumps({"result": result}))
    except HTTPException as exc:
        print(json.dumps({"error": exc.detail, "code": exc.status_code}))
