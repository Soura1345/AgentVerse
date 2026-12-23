"""Record transaction intent before broadcast. Only RPC evidence confirms a payment."""

import time

from fastapi import HTTPException
from stellar_sdk import Address, SorobanServer, TransactionEnvelope, scval

from app.network import CHAIN

RPC = CHAIN.rpc


def invocation(xdr):
    from stellar_sdk import FeeBumpTransactionEnvelope
    from stellar_sdk import xdr as wire

    outer = wire.TransactionEnvelope.from_xdr(xdr)
    if outer.type == wire.EnvelopeType.ENVELOPE_TYPE_TX_FEE_BUMP:
        env = FeeBumpTransactionEnvelope.from_xdr_object(outer, CHAIN.passphrase)
        transaction = env.transaction.inner_transaction_envelope.transaction
    else:
        env = TransactionEnvelope.from_xdr_object(outer, CHAIN.passphrase)
        transaction = env.transaction
    (op,) = transaction.operations
    call = op.host_function.invoke_contract
    return (
        env.hash_hex(),
        Address.from_xdr_sc_address(call.contract_address).address,
        call.function_name.sc_symbol.decode(),
        [scval.to_native(arg) for arg in call.args],
    )


def matches(order, action, receipt):
    _, registry, method, args = receipt
    prefix = [Address(order["buyer"]), bytes.fromhex(order["id"])]
    if registry != order["registry"]:
        return False
    if action == "fund":
        return method == "hire" and args == prefix + [
            Address(order["owner"]),
            order["agent"],
            int(order["amount"]),
        ]
    if order["registry_version"] == 2:
        if method == "resolve":
            return (
                action == "resolve"
                and len(args) == 3
                and args[:2] == prefix
                and isinstance(args[2], bool)
            )
        return (
            method in ("accept", "dispute", "deliver", "finalize")
            and method == action
            and args == prefix
        )
    return (
        method == "settle"
        and action in ("release", "refund")
        and args == prefix + [action == "refund"]
    )


def record(db, order, action, tx_hash, status="pending", ledger=None):
    db.execute(
        """INSERT INTO order_transactions
        (network,registry,order_id,action,tx_hash,ledger,confirmation,submitted_at)
        VALUES ('testnet',?,?,?,?,?,?,?)
        ON CONFLICT(network,registry,tx_hash) DO UPDATE
        SET confirmation=excluded.confirmation, ledger=excluded.ledger
        WHERE order_transactions.confirmation!='confirmed'
          AND order_transactions.order_id=excluded.order_id
          AND order_transactions.action=excluded.action""",
        (
            order["registry"],
            order["id"],
            action,
            tx_hash,
            ledger,
            status,
            int(time.time()),
        ),
    )


def register(db, order, action, envelope):
    try:
        tx = TransactionEnvelope.from_xdr(envelope, CHAIN.passphrase).transaction
        if (
            tx.source.account_id != order["buyer"]
            or not time.time()
            < tx.preconditions.time_bounds.max_time
            <= time.time() + 180
        ):
            raise ValueError
        receipt = invocation(envelope)
        if not matches(order, action, receipt):
            raise ValueError
    except Exception:
        raise HTTPException(422, "Transaction does not match this order.") from None
    record(db, order, action, receipt[0])
    return {"hash": receipt[0]}


def reconcile(db, order):
    for row in db.execute(
        """SELECT * FROM order_transactions WHERE order_id=?
        AND confirmation='pending'""",
        (order["id"],),
    ).fetchall():
        try:
            with SorobanServer(RPC) as server:
                result = server.get_transaction(row["tx_hash"])
            if result.status.value == "NOT_FOUND":
                if result.latest_ledger_close_time > row["submitted_at"] + 180:
                    record(db, order, row["action"], row["tx_hash"], "failed")
                continue
            receipt = invocation(result.envelope_xdr)
            if receipt[0] != row["tx_hash"] or not matches(
                order, row["action"], receipt
            ):
                continue
            status = "confirmed" if result.status.value == "SUCCESS" else "failed"
            capture(db, order, result)
            record(db, order, row["action"], receipt[0], status, result.ledger)
        except Exception:
            from app.operations import failure

            failure("reconciliation")
            # A failed RPC lookup must not enable another transfer.
            continue
    return [
        dict(row)
        for row in db.execute(
            """SELECT action,tx_hash,ledger,confirmation
        FROM order_transactions WHERE order_id=? ORDER BY submitted_at DESC""",
            (order["id"],),
        ).fetchall()
    ]


def capture(db, order, tx):
    """Persist only native token events from the matched successful invocation."""
    from stellar_sdk import xdr

    if (
        tx.status.value != "SUCCESS"
        or not getattr(tx, "events", None)
        or not tx.create_at
    ):
        return
    asset = CHAIN.asset
    for operation in tx.events.contract_events_xdr or []:
        for raw in operation:
            event = xdr.ContractEvent.from_xdr(raw)
            if (
                not event.contract_id
                or Address.from_raw_contract(event.contract_id.contract_id.hash).address
                != asset
            ):
                continue
            body = event.body.v0
            topics = [scval.to_native(t) for t in body.topics]
            if len(topics) < 3 or topics[0] != "transfer":
                continue
            amount = scval.to_native(body.data)
            if isinstance(amount, dict):
                amount = amount.get("amount")
            if str(amount) != order["amount"]:
                continue
            for kind, src, dest in [
                ("pending", "buyer", "registry"),
                ("released", "registry", "owner"),
                ("refunds", "registry", "buyer"),
            ]:
                if topics[1:3] == [Address(order[src]), Address(order[dest])]:
                    db.execute(
                        "INSERT INTO escrow_transfers VALUES (?,?,?,?,?,?) ON CONFLICT DO NOTHING",
                        (
                            order["id"],
                            kind,
                            tx.transaction_hash,
                            tx.ledger,
                            tx.create_at,
                            str(amount),
                        ),
                    )
                    break
