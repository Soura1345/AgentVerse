"""Run periodically against the operator's configured v2 Testnet contract."""

from app import orders
from app.events import ingest
from app.storage import database

if __name__ == "__main__":
    from app.network import preflight
    preflight()
    if not orders.REGISTRY:
        raise SystemExit("Set REGISTRY_ID.")
    while orders.ESCROW_V2 and ingest(orders.ESCROW_V2) == 100:
        pass
    # Contract state remains authoritative after an RPC history gap or a missed submission.
    with database(orders.DB) as db:
        rows = db.execute("""SELECT * FROM orders WHERE network='testnet'
            AND (status NOT IN ('Released','Refunded') OR EXISTS
            (SELECT 1 FROM order_transactions t WHERE t.order_id=orders.id AND t.confirmation='pending'))""").fetchall()
        for row in rows:
            orders.sync(db, dict(row))
