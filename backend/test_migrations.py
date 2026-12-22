"""Legacy API compatibility checks on temporary SQLite and optional test PostgreSQL."""

import hashlib
import os
import secrets
import sqlite3
from contextlib import closing, contextmanager
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import psycopg
from app import orders
from app.main import app
from fastapi.testclient import TestClient
from migrate import migrate
from psycopg.conninfo import make_conninfo
from stellar_sdk import Address, Keypair, StrKey

REGISTRY = StrKey.encode_contract(bytes(range(32)))
OWNER = Keypair.random().public_key
BUYER = Keypair.random().public_key
CASES = [
    ("paid", REGISTRY, "Released", "synthetic result", "100000000"),
    ("open", REGISTRY, "Funded", "", "30000000"),
    ("demo", "", "Awaiting funding", "", "100000000"),
]


@contextmanager
def isolated_postgres(url):
    schema = "migration_test_" + secrets.token_hex(8)
    with psycopg.connect(url, autocommit=True) as db:
        db.execute(f"CREATE SCHEMA {schema}")
        try:
            yield make_conninfo(url, options=f"-c search_path={schema}")
        finally:
            db.execute(f"DROP SCHEMA {schema} CASCADE")


def seed(db, postgres):
    # Reproduce the previous schema independently of the migration files.
    db.execute("""CREATE TABLE orders (
        id TEXT PRIMARY KEY, registry TEXT, owner TEXT, buyer TEXT, agent BIGINT,
        name TEXT, amount TEXT, filename TEXT, question TEXT, input BYTEA,
        status TEXT, started BIGINT, answer TEXT, error TEXT)""")
    if postgres:
        db.execute("ALTER TABLE orders ADD COLUMN created_at TIMESTAMPTZ DEFAULT now()")
        db.execute("CREATE TABLE order_limits (scope TEXT PRIMARY KEY, bucket BIGINT, used BIGINT)")
        db.execute("INSERT INTO order_limits VALUES ('legacy', 1, 4)")
    for secret, registry, status, answer, amount in CASES:
        nonce = hashlib.sha256(secret.encode()).hexdigest()
        db.execute(
            """INSERT INTO orders
            (id, registry, owner, buyer, agent, name, amount, filename, input, status, answer)
            VALUES (?, ?, ?, ?, 2, 'DataMind AI', ?, 'synthetic.csv', ?, ?, ?)""",
            (
                nonce,
                registry,
                OWNER if registry else "",
                BUYER if registry else "",
                amount,
                None if answer else b"units\n100\n",
                status,
                answer,
            ),
        )


def check_reads():
    client = TestClient(app)
    for secret, registry, status, answer, amount in CASES:
        with (
            patch.multiple(orders, REGISTRY=registry, PUBLISHER=OWNER if registry else ""),
            patch.object(
                orders,
                "ledger",
                return_value=dict(
                    owner=Address(OWNER),
                    id=2,
                    amount=int(amount),
                    status=int(status == "Released"),
                    refund_at=3600,
                ),
            ),
        ):
            if registry:
                with patch.object(orders, "identity", return_value=BUYER):
                    assert client.post("/api/orders/claim", json={"secret": secret}).status_code == 200
                    response = client.get("/api/orders/" + hashlib.sha256(secret.encode()).hexdigest())
            else:
                response = client.post(
                    "/api/orders/status", headers={"Authorization": "Bearer " + secret}
                )
            assert response.status_code == 200, response.text
            row = response.json()
            assert row["id"] == hashlib.sha256(secret.encode()).hexdigest()
            assert (row["status"], row["answer"], row["amount"]) == (status, answer, amount)


def snapshot(db):
    return [dict(row) for row in db.execute("SELECT * FROM orders ORDER BY id").fetchall()]


def verify(url=""):
    with (
        TemporaryDirectory() as folder,
        patch.object(orders, "DB", Path(folder) / "db"),
        patch.dict(os.environ, DATABASE_URL=url, APP_ENV="test", VERCEL="", VERCEL_ENV=""),
    ):
        target = {"url": url} if url else {"path": orders.DB}
        # Construct the pre-migration schema without requiring a deployment binding.
        from app.storage import PostgresOrders
        with (psycopg.connect(url,row_factory=psycopg.rows.dict_row) if url else orders.database(orders.DB)) as raw:
            db=PostgresOrders(raw) if url else raw
            seed(db, bool(url))
            before = snapshot(db)
        assert "002_metadata.sql" in migrate(**target)
        with orders.database(orders.DB) as db:
            after = snapshot(db)
            assert len(after) == len(before) == 3
            for old, new in zip(before, after):
                assert old.items() <= new.items()
                assert new["network"] == ("testnet" if old["registry"] else "simulated")
                assert new["created_at"] and new["updated_at"] and new["version"] >= 1
            if url:
                assert (
                    db.execute("SELECT used FROM order_limits WHERE scope='legacy'").fetchone()["used"]
                    == 4
                )
        assert migrate(**target) == []
        with orders.database(orders.DB) as db:
            assert snapshot(db) == after
        check_reads()
        with orders.database(orders.DB) as db:
            db.execute("INSERT INTO orders (id, registry, amount) VALUES ('new', '', '1')")
            db.execute("UPDATE orders SET status='Funded' WHERE id='new'")
            row = db.execute("SELECT * FROM orders WHERE id='new'").fetchone()
            assert row["version"] == 2 and row["network"] == "simulated"
            assert row["created_at"] and row["updated_at"]


def check_atomicity():
    with TemporaryDirectory() as folder:
        path = Path(folder) / "db"
        with closing(sqlite3.connect(path)) as db, db:
            seed(db, False)
            db.execute("""CREATE TRIGGER change_amount AFTER UPDATE ON orders
                BEGIN UPDATE orders SET amount='1' WHERE id=NEW.id; END""")
        try:
            migrate(path)
        except ValueError as exc:
            assert "total changed" in str(exc)
        else:
            raise AssertionError("Expected backfill mismatch to roll back")
        with closing(sqlite3.connect(path)) as db, db:
            assert not db.execute(
                "SELECT 1 FROM sqlite_master WHERE name='schema_migrations'"
            ).fetchone()
            assert "network" not in {row[1] for row in db.execute("PRAGMA table_info(orders)")}
            db.execute("DROP TRIGGER change_amount")
        migrate(path)
        with closing(sqlite3.connect(path)) as db, db:
            db.execute("UPDATE schema_migrations SET checksum='modified'")
        try:
            migrate(path)
        except ValueError as exc:
            assert "history differs" in str(exc)
        else:
            raise AssertionError("Expected modified migration to be rejected")


if __name__ == "__main__":
    check_atomicity()
    verify()
    if os.getenv("TEST_DATABASE_URL"):
        with isolated_postgres(os.environ["TEST_DATABASE_URL"]) as isolated:
            verify(isolated)
    print("PASS: legacy orders, migration replay and metadata")
