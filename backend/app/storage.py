"""Order storage. Local development can use SQLite without a database server."""

import os
import sqlite3
import time
from contextlib import contextmanager

import psycopg
from fastapi import HTTPException
from psycopg.rows import dict_row


class PostgresOrders:
    def __init__(self, connection):
        self.connection = connection

    def transaction(self):
        return self.connection.transaction()

    def execute(self, sql, params=()):
        # All queries here are static SQL using SQLite's positional markers.
        return self.connection.execute(sql.replace("?", "%s"), params)


@contextmanager
def database(path):
    url = os.getenv("DATABASE_URL")
    try:
        if url:
            with psycopg.connect(
                url,
                autocommit=True,
                row_factory=dict_row,
                connect_timeout=5,
                prepare_threshold=None,
            ) as conn:
                from app.network import CHAIN, STAGE

                binding = conn.execute(
                    "SELECT network,stage,registry,publisher,escrow FROM deployment WHERE singleton=1"
                ).fetchone()
                if (
                    binding
                    and tuple(binding.values())
                    != (
                        CHAIN.network,
                        STAGE,
                        CHAIN.registry,
                        CHAIN.publisher,
                        CHAIN.escrow,
                    )
                ) or (not binding and STAGE in ("preview", "production")):
                    raise HTTPException(503, "Database deployment mismatch.")
                yield PostgresOrders(conn)
        elif os.getenv("VERCEL") or os.getenv("APP_ENV") in ("preview", "production"):
            raise HTTPException(503, "Order storage is not configured.")
        else:
            db = sqlite3.connect(path, isolation_level=None)
            try:
                db.row_factory = sqlite3.Row
                yield db
            finally:
                db.close()
    except (psycopg.Error, sqlite3.Error) as exc:
        raise HTTPException(
            503, "Order storage unavailable. Please retry later."
        ) from exc


@contextmanager
def transaction(db):
    if isinstance(db, PostgresOrders):
        with db.transaction():
            yield
    else:
        with db:
            db.execute("BEGIN IMMEDIATE")
            yield


def reserve(db, scope, seconds, limit, units=1):
    """Atomic fixed-window budget across all serverless instances."""
    bucket = int(time.time()) // seconds
    row = db.execute(
        """INSERT INTO order_limits VALUES (?, ?, ?)
        ON CONFLICT (scope) DO UPDATE SET bucket=excluded.bucket,
        used=CASE WHEN order_limits.bucket=excluded.bucket
                  THEN order_limits.used+excluded.used ELSE excluded.used END
        RETURNING used""",
        (scope, bucket, units),
    ).fetchone()
    if row["used"] > limit:
        raise HTTPException(429, "Beta usage limit reached. Please retry later.")


def check_upload(db, size):
    if isinstance(db, PostgresOrders):
        reserve(db, "orders", 60, 15)
        reserve(db, "bytes", 86400, 64 * 1024 * 1024, size)
