"""Apply the ordered SQL files atomically, outside the API process."""
import argparse
import hashlib
import os
import sqlite3
from contextlib import closing
from pathlib import Path

import psycopg

ROOT = Path(__file__).resolve().parent / "migrations"


def apply_sql(db, sql):
    if isinstance(db, sqlite3.Connection):
        # executescript would implicitly commit the migration transaction.
        statement = ""
        for line in sql.splitlines(keepends=True):
            statement += line
            if sqlite3.complete_statement(statement):
                db.execute(statement)
                statement = ""
        if statement.strip():
            raise ValueError("Incomplete SQLite migration")
    else:
        db.execute(sql)


def totals(db):
    # Amounts are decimal strings in stroops. Avoid floating point conversion.
    if isinstance(db, psycopg.Connection):
        return db.execute("SELECT count(*), COALESCE(sum(amount::numeric), 0) FROM orders").fetchone()
    count = amount = 0
    for (value,) in db.execute("SELECT amount FROM orders"):
        count += 1
        amount += int(value)
    return count, amount


def apply_pending(db, dialect):
    files = sorted([*ROOT.glob("*.sql"), *(ROOT / dialect).glob("*.sql")],
                   key=lambda path: path.name)
    plan = []
    for number, path in enumerate(files, 1):
        if not path.name.startswith(f"{number:03d}_"):
            raise ValueError(f"Missing or duplicate migration near {path.name}")
        sql = path.read_text(encoding="utf-8")
        plan.append((path.name, hashlib.sha256(sql.encode()).hexdigest(), sql))

    db.execute("""CREATE TABLE IF NOT EXISTS schema_migrations (
        filename TEXT PRIMARY KEY, checksum TEXT NOT NULL,
        applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)""")
    history = db.execute("SELECT filename, checksum FROM schema_migrations ORDER BY filename").fetchall()
    if history != [(name, digest) for name, digest, _ in plan[:len(history)]]:
        raise ValueError("Migration history differs from disk. Restore the original SQL files.")
    pending = plan[len(history):]
    if not pending:
        return []

    marker = "?" if dialect == "sqlite" else "%s"
    before = None
    for name, digest, sql in pending:
        if name == "002_metadata.sql":
            if dialect == "postgres":
                db.execute("LOCK TABLE orders IN SHARE ROW EXCLUSIVE MODE")
            before = totals(db)
        apply_sql(db, sql)
        db.execute(f"INSERT INTO schema_migrations (filename, checksum) VALUES ({marker}, {marker})",
                   (name, digest))
    if before is not None:
        after = totals(db)
        if before != after:
            raise ValueError("Order count or total changed during migration")
        print(f"Backfill verified: {after[0]} orders, {after[1]} stroops before and after")
    return [name for name, _, _ in pending]


def migrate(path=None, *, url=None):
    if bool(path) == bool(url):
        raise ValueError("Choose one SQLite file or PostgreSQL URL")
    if url:
        with psycopg.connect(url, connect_timeout=5, prepare_threshold=None) as db:
            db.execute("SELECT pg_advisory_xact_lock(12008352)")
            return apply_pending(db, "postgres")
    with closing(sqlite3.connect(path, timeout=30)) as db, db:
        db.execute("BEGIN IMMEDIATE")
        return apply_pending(db, "sqlite")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    target = parser.add_mutually_exclusive_group(required=True)
    target.add_argument("--sqlite", type=Path)
    target.add_argument("--postgres", action="store_true", help="Use exported DATABASE_URL")
    args = parser.parse_args()
    if args.postgres and not os.getenv("DATABASE_URL"):
        parser.error("Export DATABASE_URL for --postgres")
    applied = migrate(url=os.environ["DATABASE_URL"]) if args.postgres else migrate(args.sqlite)
    print("Applied " + ", ".join(applied) if applied else "Already up to date")
