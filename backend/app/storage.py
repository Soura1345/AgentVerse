"""Order storage. Local development can use SQLite without a database server."""
import os
import sqlite3
import time
from contextlib import contextmanager

import psycopg
from fastapi import HTTPException
from psycopg.rows import dict_row

SCHEMA = """CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY, registry TEXT, owner TEXT, buyer TEXT, agent BIGINT,
    name TEXT, amount TEXT, filename TEXT, question TEXT, input BYTEA,
    status TEXT, started BIGINT, answer TEXT, error TEXT)"""


class PostgresOrders:
    def __init__(self, connection):
        self.connection = connection

    def execute(self, sql, params=()):
        # All queries here are static SQL using SQLite's positional markers.
        return self.connection.execute(sql.replace("?", "%s"), params)


@contextmanager
def database(path):
    url = os.getenv("DATABASE_URL")
    try:
        if url:
            with psycopg.connect(url, autocommit=True, row_factory=dict_row,
                                 connect_timeout=5, prepare_threshold=None) as conn:
                if not conn.execute("SELECT to_regclass('order_limits') AS existing").fetchone()["existing"]:
                    with conn.transaction():
                        conn.execute("SELECT pg_advisory_xact_lock(12008352)")
                        conn.execute(SCHEMA)
                        conn.execute("""CREATE TABLE IF NOT EXISTS order_limits (
                            scope TEXT PRIMARY KEY, bucket BIGINT, used BIGINT)""")
                        conn.execute("""ALTER TABLE orders ADD COLUMN IF NOT EXISTS
                            created_at TIMESTAMPTZ DEFAULT now()""")
                yield PostgresOrders(conn)
        elif os.getenv("VERCEL") or os.getenv("APP_ENV") == "production":
            raise HTTPException(503, "Order storage is not configured.")
        else:
            db = sqlite3.connect(path, isolation_level=None)
            try:
                db.row_factory = sqlite3.Row
                db.execute(SCHEMA)
                yield db
            finally:
                db.close()
    except (psycopg.Error, sqlite3.Error) as exc:
        raise HTTPException(503, "Order storage unavailable. Please retry later.") from exc

def reserve(db, scope, seconds, limit, units=1):
    """Atomic fixed-window budget across all serverless instances."""
    if not isinstance(db, PostgresOrders):
        return
    bucket = int(time.time()) // seconds
    row = db.execute("""INSERT INTO order_limits VALUES (?, ?, ?)
        ON CONFLICT (scope) DO UPDATE SET bucket=excluded.bucket,
        used=CASE WHEN order_limits.bucket=excluded.bucket
                  THEN order_limits.used+excluded.used ELSE excluded.used END
        RETURNING used""", (scope, bucket, units)).fetchone()
    if row["used"] > limit:
        raise HTTPException(429, "Beta usage limit reached. Please retry later.")


def check_upload(db, size):
    if isinstance(db, PostgresOrders):
        reserve(db, "orders", 60, 15)
        reserve(db, "bytes", 86400, 64 * 1024 * 1024, size)
        db.execute("""UPDATE orders SET input=NULL, question=''
                      WHERE created_at < now() - interval '24 hours'
                      AND input IS NOT NULL AND status != 'Running'""")
