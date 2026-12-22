"""Page the Testnet event stream. Advance the checkpoint only after all writes."""

from stellar_sdk import SorobanServer, scval, xdr
from stellar_sdk.soroban_rpc import EventFilter, EventFilterType

from app import history, orders
from app.storage import database, transaction


def ingest(contract, start=None):
    if not contract or contract != orders.ESCROW_V2:
        raise ValueError("Unconfigured indexer contract")
    with database(orders.DB) as db, SorobanServer(history.RPC) as server:
        checkpoint = db.execute(
            "SELECT * FROM index_cursors WHERE network='testnet' AND registry=?",
            (contract,),
        ).fetchone()
        health = server.get_health()
        # RPC can return an empty page well before the chain tip. Only advance
        # to the explicit exclusive end of a bounded range after draining it.
        previous = checkpoint["cursor"] if checkpoint else ""
        first = start or (
            checkpoint["ledger"] + 1
            if previous.startswith("range:")
            else health.oldest_ledger
        )
        first = max(first, health.oldest_ledger)
        total = 0
        while first <= health.latest_ledger:
            end = min(first + 9000, health.latest_ledger + 1)
            cursor = None
            while True:
                page = server.get_events(
                    start_ledger=None if cursor else first,
                    end_ledger=None if cursor else end,
                    cursor=cursor,
                    limit=100,
                    filters=[
                        EventFilter(
                            type=EventFilterType.CONTRACT, contractIds=[contract]
                        )
                    ],
                )
                if page.latest_ledger < end - 1:
                    raise ValueError("RPC replica behind requested range")
                selected = [event for event in page.events if event.ledger < end]
                process(db, server, contract, selected)
                total += len(selected)
                if len(selected) < 100:
                    break
                if not page.cursor or page.cursor == cursor:
                    raise ValueError("Stalled event cursor")
                cursor = page.cursor
            marker = f"range:{end - 1}"
            with transaction(db):
                changed = db.execute(
                    """INSERT INTO index_cursors VALUES ('testnet',?,?,?)
                  ON CONFLICT(network,registry) DO UPDATE SET cursor=excluded.cursor,ledger=excluded.ledger
                  WHERE index_cursors.cursor=?""",
                    (contract, marker, end - 1, previous),
                )
                if not changed.rowcount:
                    break
            previous = marker
            first = end
        return total


def process(db, server, contract, events):
    for event in events:
        tag, buyer, nonce = [
            scval.to_native(xdr.SCVal.from_xdr(t)) for t in event.topic
        ]
        if tag != "escrow_v2" or event.contract_id != contract:
            continue
        tx = server.get_transaction(event.transaction_hash)
        if tx.status.value != "SUCCESS" or tx.ledger != event.ledger:
            raise ValueError("Missing transaction evidence")
        receipt = history.invocation(tx.envelope_xdr)
        tx_hash, registry, method, args = receipt
        if (
            tx_hash != event.transaction_hash
            or registry != contract
            or args[:2] != [buyer, nonce]
        ):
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
            orders.sync(db, dict(order))
            history.capture(db, order, tx)
            history.record(db, order, action, tx_hash, "confirmed", tx.ledger)
