"""Audit Testnet TTLs. The default is read-only. Use a separate funded operator identity."""

import argparse
import subprocess

from app import orders
from app.history import RPC
from app.storage import database
from stellar_sdk import SorobanServer, scval, xdr

MINIMUM = 220000
TARGET = 300000


def maintain(server, args, contract, key=None, wasm=None):
    flags = ["--id", contract]
    if wasm:
        flags = ["--wasm-hash", wasm.hex()]
        entry = xdr.LedgerKey(
            xdr.LedgerEntryType.CONTRACT_CODE, contract_code=xdr.LedgerKeyContractCode(xdr.Hash(wasm))
        )
        rows = server.get_ledger_entries([entry]).entries
        row = rows[0] if rows else None
    else:
        if key:
            flags += ["--key-xdr", key.to_xdr()]
        instance = xdr.SCVal(xdr.SCValType.SCV_LEDGER_KEY_CONTRACT_INSTANCE)
        row = server.get_contract_data(contract, key or instance)
    remaining = row.live_until_ledger - args.ledger if row else 0
    label = "Wasm" if wasm else "entry" if key else "instance"
    print(contract, label, remaining, "ledgers remaining")
    if remaining < MINIMUM:
        operation = "extend" if row else "restore"
        if args.apply and (row or args.restore):
            subprocess.run(
                [
                    "stellar",
                    "contract",
                    operation,
                    *flags,
                    "--ledgers-to-extend",
                    str(TARGET),
                    "--source-account",
                    args.apply,
                    "--network",
                    "testnet",
                ],
                check=True,
            )
            if wasm:
                refreshed = server.get_ledger_entries([entry]).entries
                row = refreshed[0] if refreshed else None
            else:
                row = server.get_contract_data(contract, key or instance)
            if not row or row.live_until_ledger - args.ledger < MINIMUM:
                raise RuntimeError(
                    "Storage lifetime not confirmed. Recheck the entry before proceeding."
                )
        else:
            args.alert = True
            print("Action required:", operation, *flags)
    if row and not key and not wasm:
        executable = xdr.LedgerEntryData.from_xdr(row.xdr).contract_data.val.instance.executable
        maintain(server, args, contract, wasm=executable.wasm_hash.hash)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", metavar="OPERATOR_ALIAS")
    parser.add_argument("--restore", action="store_true")
    args = parser.parse_args()
    args.alert = False
    if not orders.REGISTRY:
        raise SystemExit("Testnet registry required")
    with database(orders.DB) as db, SorobanServer(RPC) as server:
        args.ledger = server.get_health().latest_ledger
        for contract in {orders.REGISTRY, orders.ESCROW_V2} - {""}:
            maintain(server, args, contract)
        for row in db.execute(
            """SELECT publisher,listing_id FROM agents WHERE registry=?
                AND live_version>0""",
            (orders.REGISTRY,),
        ).fetchall():
            key = scval.to_vec([scval.to_address(row["publisher"]), scval.to_uint32(row["listing_id"])])
            maintain(server, args, orders.REGISTRY, key)
        for row in db.execute("""SELECT registry,buyer,id FROM orders WHERE network='testnet'
                AND payment NOT IN ('Released','Refunded','Awaiting funding')""").fetchall():
            key = scval.to_vec(
                [scval.to_address(row["buyer"]), scval.to_bytes(bytes.fromhex(row["id"]))]
            )
            maintain(server, args, row["registry"], key)
    if args.alert:
        raise SystemExit("Review low or unavailable Testnet entries.")


if __name__ == "__main__":
    from app.network import preflight
    preflight()
    main()
