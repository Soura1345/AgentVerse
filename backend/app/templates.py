"""Text-only templates. No source execution or user-selected network destinations."""

import re
from fastapi import HTTPException

TEXT = ("resume", "code", "research")
SOURCES = (
    "https://www.rfc-editor.org/rfc/rfc8259.txt",
    "https://www.rfc-editor.org/rfc/rfc4180.txt",
)


def validate(data, kind):
    try:
        text = data.decode("utf-8-sig")
        if not text.strip() or len(data) > 65536 or "\0" in text:
            raise ValueError
        if kind == "resume":
            cv, job = text.replace("\r", "").split("\n---JOB---\n")
            if (
                not cv.strip()
                or not job.strip()
                or re.search(r"@|\d[\d ()+-]{8,}\d", text)
            ):
                raise ValueError
        if kind == "research" and (len(text) > 240 or not terms(text)):
            raise ValueError
        return text
    except ValueError:
        raise HTTPException(
            422, "Use redacted UTF-8 text within the template limits."
        ) from None


def terms(text):
    return {
        w
        for w in re.findall(r"[a-z][a-z0-9+#.]{1,30}", text.lower())
        if w
        not in {
            "the",
            "and",
            "with",
            "for",
            "are",
            "how",
            "from",
            "what",
            "is",
            "in",
            "of",
            "to",
        }
    }


def retrieve(url):
    import httpx

    chunks = bytearray()
    with httpx.stream(
        "GET", url, timeout=3, follow_redirects=False, trust_env=False
    ) as response:
        response.raise_for_status()
        for chunk in response.iter_bytes(8192):
            chunks.extend(chunk)
            if len(chunks) > 100000:
                raise ValueError
    return chunks.decode()


def run(data, kind):
    text = validate(data, kind)
    lines = []
    if kind == "resume":
        cv, job = text.replace("\r", "").split("\n---JOB---\n")
        skills = terms(cv)
        for i, line in enumerate(job.splitlines(), 1):
            gaps = sorted(terms(line) - skills)
            if gaps:
                lines.append(
                    f"Job L{i} · terms absent from resume · " + ", ".join(gaps)
                )
        fallback = "No keyword gaps found. Verify experience manually."
    elif kind == "code":
        for i, line in enumerate(text.splitlines(), 1):
            for pattern, message in [
                (r"\b(print|console\.log)\s*\(", "Check debug output before shipping."),
                (r"\b(TODO|FIXME)\b", "Resolve outstanding work."),
                (r"^\s*except\s*:", "Catch specific exceptions."),
            ]:
                if re.search(pattern, line):
                    lines.append(f"source.txt:{i} · {message}")
        fallback = "No matching lint rules. Manual review still required."
    else:
        query = terms(text)
        for url in SOURCES:
            paragraphs = [
                " ".join(p.split())
                for p in retrieve(url).split("\n\n")
                if 40 < len(p) < 900
            ]
            matches = sorted(
                ((len(query & terms(p)), p) for p in paragraphs), reverse=True
            )
            if matches and matches[0][0]:
                lines.append(matches[0][1] + "\n" + url)
        fallback = "No matching evidence in the permitted RFC collection."
    return dict(version=1, lines=lines[:50], text="\n".join(lines[:50]) or fallback)
