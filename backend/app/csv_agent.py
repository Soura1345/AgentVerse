import csv
import math
from io import StringIO
from statistics import fmean

from fastapi import HTTPException


def analyze_csv(data: bytes) -> str:
    if any(c < 32 and c not in (9, 10, 13) for c in data):
        raise HTTPException(422, "Use a text CSV.")
    try:
        reader = csv.reader(StringIO(data.decode("utf-8-sig"), newline=""), strict=True)
        headers = [name.strip() for name in next(reader)]
        if (
            any(len(h) > 128 for h in headers)
            or not 1 <= len(headers) <= 50
            or not all(headers)
            or len(set(headers)) != len(headers)
        ):
            raise HTTPException(422, "Use 1–50 unique, nonempty column names.")
        columns = [[] for _ in headers]
        count = 0
        for row in reader:
            if not row:
                continue
            count += 1
            if count > 10000 or len(row) != len(headers):
                raise HTTPException(422, "Use up to 10,000 rows matching the header width.")
            for values, cell in zip(columns, row):
                if len(cell) > 8192:
                    raise HTTPException(422, "Use cells up to 8192 characters.")
                if cell.strip():
                    values.append(cell.strip())
        if not count:
            raise StopIteration
    except (StopIteration, UnicodeError, csv.Error):
        raise HTTPException(422, "Choose a UTF-8 CSV with headers and data.") from None

    lines = [f"{count} rows · {len(headers)} columns"]
    for header, values in zip(headers, columns):
        summary = f"{header} — {count - len(values)} missing"
        try:
            numbers = list(map(float, values))
            if numbers and all(map(math.isfinite, numbers)):
                summary += f" · min {min(numbers):g} · mean {fmean(numbers):g} · max {max(numbers):g}"
            else:
                raise ValueError
        except (ValueError, OverflowError):
            summary += f" · {len(set(values))} distinct values"
        lines.append(summary)
    return "\n".join(lines)
