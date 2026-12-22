"""One-time explicit binding after migrations, before API or worker startup."""

import os
import psycopg
from app.network import CHAIN, STAGE, preflight


def bind(db):
    expected = ("testnet", STAGE, CHAIN.registry, CHAIN.publisher, CHAIN.escrow)
    if db.execute(
        """SELECT 1 FROM orders WHERE network!='testnet' OR listing_registry!=%s OR registry NOT IN (%s,%s) LIMIT 1""",
        (CHAIN.registry, CHAIN.registry, CHAIN.escrow),
    ).fetchone():
        raise RuntimeError("Restore a matching Testnet database.")
    db.execute(
        "INSERT INTO deployment VALUES (1,%s,%s,%s,%s,%s) ON CONFLICT DO NOTHING",
        expected,
    )
    if (
        db.execute(
            "SELECT network,stage,registry,publisher,escrow FROM deployment"
        ).fetchone()
        != expected
    ):
        raise RuntimeError("Database already bound to another deployment.")


if __name__ == "__main__":
    if STAGE not in ("production", "preview"):
        raise SystemExit("Set APP_ENV to preview or production")
    preflight()
    with psycopg.connect(os.environ["DATABASE_URL"]) as db:
        bind(db)
