"""Deterministic table profiling. No spreadsheet or user code is evaluated."""

import csv, math, re
from collections import Counter
from io import BytesIO, StringIO
from statistics import fmean
from zipfile import ZipFile
from fastapi import HTTPException


def workbook(data):
    from openpyxl import load_workbook

    try:
        with ZipFile(BytesIO(data)) as archive:
            entries = archive.infolist()
            if (
                len(entries) > 100
                or sum(i.file_size for i in entries) > 12 * 1024**2
                or any(i.filename.lower().endswith(".bin") for i in entries)
            ):
                raise ValueError
        from defusedxml.ElementTree import iterparse

        with ZipFile(BytesIO(data)) as archive:
            for entry in entries:
                if entry.filename.startswith(
                    "xl/worksheets/"
                ) and entry.filename.endswith(".xml"):
                    for _, element in iterparse(archive.open(entry)):
                        if element.tag.endswith("}c") and not re.fullmatch(
                            r"(?:[A-Z]|A[A-X])[1-9][0-9]{0,4}", element.get("r", "")
                        ):
                            raise ValueError
                        element.clear()
        book = load_workbook(
            BytesIO(data), read_only=True, keep_links=False, data_only=False
        )
        if len(book.worksheets) != 1:
            raise ValueError
        sheet = book.worksheets[0]
        if (sheet.max_row or 0) > 10001 or (sheet.max_column or 0) > 50:
            raise ValueError
        sheet.reset_dimensions()
        for row in sheet.iter_rows(max_col=51):
            if any(c.data_type == "f" for c in row) or row[-1].value is not None:
                raise ValueError
            yield [str(c.value) if c.value is not None else "" for c in row[:-1]]
    except Exception:
        raise HTTPException(
            422, "Use one bounded XLSX sheet without formulas or macros."
        ) from None


def safe(text):
    return (
        "'" + text
        if text.lstrip().startswith(("=", "+", "-", "@", "＝", "＋", "－", "＠"))
        or text.startswith(("\t", "\r", "\n"))
        else text
    )


def analyze_csv(data: bytes, clean=False):
    xlsx = data.startswith(b"PK")
    if not xlsx and any(c < 32 and c not in (9, 10, 13) for c in data):
        raise HTTPException(422, "Use a text CSV.")
    output = StringIO()
    writer = csv.writer(output)
    changes = 0
    try:
        reader = (
            workbook(data)
            if xlsx
            else csv.reader(StringIO(data.decode("utf-8-sig"), newline=""), strict=True)
        )
        raw = next(reader)
        if xlsx:
            while raw and not raw[-1]:
                raw.pop()
        headers = [h.strip() for h in raw]
        if (
            not 1 <= len(headers) <= 50
            or any(not h or len(h) > 128 for h in headers)
            or len(set(h.casefold() for h in headers)) != len(headers)
        ):
            raise HTTPException(422, "Use 1–50 unique nonempty column names.")
        if clean:
            writer.writerow(map(safe, headers))
        columns = [[] for _ in headers]
        count = 0
        for row in reader:
            if not row:
                continue
            count += 1
            if (
                count > 10000
                or (xlsx and any(row[len(headers) :]))
                or (not xlsx and len(row) != len(headers))
            ):
                raise HTTPException(
                    422, "Use up to 10,000 rows matching the header width."
                )
            row = row[: len(headers)]
            if any(len(v) > 8192 for v in row):
                raise HTTPException(422, "Cell too long.")
            trimmed = [v.strip() for v in row]
            changes += sum(a != b for a, b in zip(row, trimmed))
            if clean:
                writer.writerow(map(safe, trimmed))
            for col, v in zip(columns, trimmed):
                if v:
                    col.append(v)
        if not count:
            raise StopIteration
    except (StopIteration, UnicodeError, csv.Error):
        raise HTTPException(
            422, "Choose a UTF-8 CSV or XLSX with headers and data."
        ) from None
    if clean:
        return output.getvalue()
    lines = [f"{count} rows · {len(headers)} columns"]
    stats = []
    for name, values in zip(headers, columns):
        missing = count - len(values)
        freq = Counter(values)
        col = dict(
            name=name,
            missing=missing,
            distinct=len(freq),
            distribution=[[v[:128], n] for v, n in freq.most_common(5)],
        )
        line = f"{name} — {missing} missing"
        try:
            numbers = list(map(float, values))
            if not numbers or not all(
                math.isfinite(v) and abs(v) <= 1e100 for v in numbers
            ):
                raise ValueError
            col.update(
                min=min(numbers),
                mean=fmean(numbers),
                max=max(numbers),
                trend=numbers[-1] - numbers[0],
            )
            line += f" · min {col['min']:g} · mean {col['mean']:g} · max {col['max']:g} · change {col['trend']:g}"
        except (ValueError, OverflowError):
            line += f" · {len(freq)} distinct values"
        stats.append(col)
        lines.append(line)
    return dict(
        version=1, rows=count, columns=stats, trim_count=changes, text="\n".join(lines)
    )


def ask(report, question):
    if not question.strip():
        return report["text"]
    match = re.fullmatch(
        r"(?:what is (?:the )?)?(mean|average|min|max|trend|missing|distinct)(?: values?)? (?:of |in |for )?(.+?)\??",
        question.strip(),
        re.I,
    )
    if match:
        key, name = match.groups()
        key = "mean" if key.lower() == "average" else key.lower()
        for col in report["columns"]:
            if col["name"].casefold() == name.casefold() and key in col:
                return f"{key} · {name} = {col[key]}\n" + report["text"]
    raise HTTPException(
        422,
        "Ask for mean, min, max, trend, missing or distinct followed by a column name.",
    )
