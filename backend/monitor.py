"""Use a nonzero exit and JSON alerts for the deployment's incident receiver."""

import subprocess, sys
from app import orders, operations
from app.storage import database


def monitor():
    with database(orders.DB) as db:
        metrics = operations.inspect(db)
    if orders.REGISTRY:
        try:
            orders.preflight()
            from stellar_sdk import SorobanServer

            with database(orders.DB) as db, SorobanServer(orders.CHAIN.rpc) as rpc:
                if orders.ESCROW_V2:
                    checkpoint = db.execute(
                        "SELECT ledger FROM index_cursors WHERE network='testnet' AND registry=?",
                        (orders.ESCROW_V2,),
                    ).fetchone()
                    if (
                        not checkpoint
                        or rpc.get_health().latest_ledger - checkpoint["ledger"] > 120
                    ):
                        metrics["index_lag"] = 1
                legacy = db.execute(
                    "SELECT buyer,id FROM orders WHERE network='testnet' AND registry_version=1 AND registry=? AND payment='Funded'",
                    (orders.REGISTRY,),
                ).fetchall()
                from stellar_sdk import scval

                for r in legacy:
                    key = scval.to_vec(
                        [
                            scval.to_address(r["buyer"]),
                            scval.to_bytes(bytes.fromhex(r["id"])),
                        ]
                    )
                    value = orders.ledger(key)
                    if not value or value["status"] != 0:
                        metrics["legacy_drift"] = metrics.get("legacy_drift", 0) + 1
            result = subprocess.run(
                [sys.executable, "maintain_storage.py"],
                timeout=180,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            if result.returncode:
                metrics["storage_expiry_or_unavailable"] = 1
        except Exception:
            metrics["network_or_storage_unavailable"] = 1
    with database(orders.DB) as db:
        operations.notify(db, metrics)
    return bool(metrics)


if __name__ == "__main__":
    try:
        sys.exit(int(monitor()))
    except Exception:
        operations.log("alert.monitor_unavailable")
        sys.exit(2)
