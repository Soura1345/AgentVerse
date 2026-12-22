"""Build a private outage inventory without writing any order or ledger state."""

import argparse, json, os, time
from stellar_sdk import scval
from app import orders, operations
from app.storage import database


def route(row, state):
    v = row["registry_version"]
    if (
        v not in (1, 2)
        or row["registry"] != (orders.ESCROW_V2 if v == 2 else orders.REGISTRY)
        or row["listing_registry"] != orders.REGISTRY
    ):
        raise ValueError("Unknown deployment")
    if state is None:
        if row["payment"] != "Awaiting funding":
            raise ValueError("Missing escrow")
        return "recheck pending receipt before funding", None
    if (
        state["owner"].address != row["owner"]
        or str(state["amount"]) != row["amount"]
        or state["id"] != row["agent"]
    ):
        raise ValueError("Different escrow")
    status = state["status"]
    if v == 2 and (
        state["version"] != 2
        or state["asset"].address != orders.CHAIN.asset
        or state["buyer"].address != row["buyer"]
        or state["nonce"].hex() != row["id"]
        or state["fee"] != 0
    ):
        raise ValueError("Different terms")
    if status in (1, 2):
        return "reconcile terminal transfer", None
    if v == 1 and status == 0 and state["refund_at"] > 0:
        return "buyer settle to release or settle --refund from deadline", state[
            "refund_at"
        ]
    if v == 2 and state["deadline"] > 0:
        actions = {
            0: "delivery signer deliver before deadline or finalize refund at deadline",
            3: "buyer accept or dispute before deadline or finalize release at deadline",
            4: "resolver resolve before deadline or finalize refund at deadline",
        }
        return actions[status], state["deadline"]
    raise ValueError("Unknown status")


def audit(path):
    orders.preflight()
    if not orders.REGISTRY:
        raise ValueError("Testnet registry required")
    with database(orders.DB) as db:
        rows = db.execute("""SELECT id,buyer,owner,registry,listing_registry,registry_version,amount,agent,payment
            FROM orders WHERE network='testnet' AND payment NOT IN ('Released','Refunded') ORDER BY id""").fetchall()
        pending = db.execute(
            "SELECT count(*) AS n FROM order_transactions WHERE confirmation='pending'"
        ).fetchone()["n"]
        missing = db.execute("""SELECT count(*) AS n FROM orders o WHERE o.network='testnet' AND o.payment IN ('Released','Refunded')
        AND NOT EXISTS(SELECT 1 FROM escrow_transfers t WHERE t.order_id=o.id AND t.stroops=o.amount AND
        t.kind=CASE WHEN o.payment='Released' THEN 'released' ELSE 'refunds' END)""").fetchone()[
            "n"
        ]
    inventory = []
    blocked = bool(pending or missing)
    for row in rows:
        try:
            key = scval.to_vec(
                [
                    scval.to_address(row["buyer"]),
                    scval.to_bytes(bytes.fromhex(row["id"])),
                ]
            )
            state = orders.ledger(key, row["registry"])
            action, deadline = route(row, state)
            if state and state["status"] in (1, 2):
                blocked = True
        except Exception:
            action, deadline = "BLOCKED · restore ledger evidence and recheck", None
            blocked = True
        inventory.append(dict(**dict(row), action=action, deadline=deadline))
    with os.fdopen(
        os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "w"
    ) as f:
        json.dump(
            dict(
                network="testnet",
                timestamp=int(time.time()),
                pending=pending,
                missing=missing,
                orders=inventory,
            ),
            f,
        )
    operations.log(
        "alert.release_blocked" if blocked else "paths.verified", count=len(rows)
    )
    return blocked


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--output", required=True)
    raise SystemExit(int(audit(p.parse_args().output)))
