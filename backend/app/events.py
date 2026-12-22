"""Page the Testnet event stream. Advance the checkpoint only after all writes."""

from fastapi import HTTPException
from stellar_sdk import SorobanServer, scval, xdr
from stellar_sdk.soroban_rpc import EventFilter, EventFilterType

from app import history, orders
from app.storage import database, transaction


def ingest(contract, start=None):
    if not contract or contract!=orders.ESCROW_V2:raise ValueError("Unconfigured indexer contract")
    with database(orders.DB) as db, SorobanServer(history.RPC) as server:
        checkpoint = db.execute(
            "SELECT * FROM index_cursors WHERE network='testnet' AND registry=?", (contract,)
        ).fetchone()
        health = server.get_health()
        cursor = checkpoint["cursor"] if checkpoint else None
        first = start or health.oldest_ledger
        if checkpoint and checkpoint["ledger"] < health.oldest_ledger:
            cursor = None
            first = health.oldest_ledger
        page = server.get_events(
            start_ledger=None if cursor else first,
            cursor=cursor,
            limit=100,
            filters=[EventFilter(type=EventFilterType.CONTRACT, contractIds=[contract])],
        )
        for event in page.events:
            tag, buyer, nonce = [scval.to_native(xdr.SCVal.from_xdr(t)) for t in event.topic]
            if tag != "escrow_v2" or event.contract_id != contract:
                continue
            tx = server.get_transaction(event.transaction_hash)
            if tx.status.value != "SUCCESS" or tx.ledger != event.ledger:
                raise ValueError("Missing transaction evidence")
            receipt = history.invocation(tx.envelope_xdr)
            tx_hash, registry, method, args = receipt
            if tx_hash != event.transaction_hash or registry != contract or args[:2] != [buyer, nonce]:
                raise ValueError("Inconsistent event and invocation")
            action = "fund" if method == "hire" else method
            db.execute(
                """INSERT INTO escrow_events VALUES ('testnet',?,?,?,?,?,?)
                ON CONFLICT DO NOTHING""",
                (contract, tx_hash, event.id, event.ledger, nonce.hex(), action),
            )
            order = db.execute(
                """SELECT * FROM orders WHERE id=? AND buyer=? AND registry=?
                AND network='testnet' AND registry_version=2""",
                (nonce.hex(), buyer.address, contract),
            ).fetchone()
            if order and history.matches(order, action, receipt):
                try:
                    orders.sync(db, dict(order))
                except HTTPException as exc:
                    if exc.status_code != 409:
                        raise
                    continue
                history.capture(db, order, tx)
                history.record(db, order, action, tx_hash, "confirmed", tx.ledger)
        with transaction(db):
            db.execute(
                """INSERT INTO index_cursors VALUES ('testnet',?,?,?)
                ON CONFLICT(network,registry) DO UPDATE SET cursor=excluded.cursor,ledger=excluded.ledger
                WHERE index_cursors.cursor=?""",
                (
                    contract,
                    page.cursor,
                    page.events[-1].ledger if page.events else page.latest_ledger,
                    checkpoint["cursor"] if checkpoint else "",
                ),
            )
        return len(page.events)
