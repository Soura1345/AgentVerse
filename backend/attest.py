"""Dedicated Testnet delivery service. Run separately from the API and resolver."""

import argparse
import subprocess
import time

from app import orders
from app.storage import database


def deliver(alias):
    if not orders.ESCROW_V2:
        raise SystemExit("Set ESCROW_V2_ID.")
    with database(orders.DB) as db:
        rows = db.execute(
            """SELECT * FROM orders WHERE network='testnet' AND registry=?
            AND registry_version=2 AND payment='Funded' AND execution='Ready'
            AND status='Ready' AND answer!='' AND verified_buyer=buyer AND result_expires>?""",
            (orders.ESCROW_V2, int(time.time())),
        ).fetchall()
        for row in rows:
            task = orders.sync(db, dict(row))
            if task["payment"] != "Funded" or task["deadline"] <= time.time():
                continue
            subprocess.run(
                [
                    "stellar",
                    "contract",
                    "invoke",
                    "--network",
                    "testnet",
                    "--id",
                    orders.ESCROW_V2,
                    "--source-account",
                    alias,
                    "--",
                    "deliver",
                    "--buyer",
                    task["buyer"],
                    "--nonce",
                    task["id"],
                ],
                check=True,
                timeout=90,
            )
            orders.sync(db, dict(row))


if __name__ == "__main__":
    from app.network import preflight
    preflight()
    parser = argparse.ArgumentParser()
    parser.add_argument("--delivery-alias", required=True)
    deliver(parser.parse_args().delivery_alias)
