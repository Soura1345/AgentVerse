"""Signed v2 Testnet exercise for a freshly deployed, isolated demo."""

import argparse
import os
import secrets
import subprocess

from testnet_market import cli, invoke


def exercise(contract, resume=None):
    os.environ.update(
        PYTHON_DOTENV_DISABLED="1", DATABASE_URL="", REGISTRY_ID="", ESCROW_V2_ID="", AGENT_PUBLISHER=""
    )
    from app import orders
    from stellar_sdk import scval

    owner = cli("keys", "address", "avcreator1")
    buyer = cli("keys", "address", "avbuyer")

    for dispute in (False, True):
        nonce = resume if resume and not dispute else secrets.token_hex(32)
        print("Testnet order", nonce, flush=True)
        params = ["--buyer", buyer, "--nonce", nonce]

        def call(actor, method, *args):
            return invoke(contract, actor, method, *params, *args)

        def reject(actor, method, *args):
            try:
                call(actor, method, *args)
            except subprocess.CalledProcessError as exc:
                if not any(
                    reason in exc.stderr.lower() for reason in ("missing signing key", "invalidaction")
                ):
                    raise
            else:
                raise AssertionError("Unexpected authorization or transition")

        def state(expected):
            key = scval.to_vec([scval.to_address(buyer), scval.to_bytes(bytes.fromhex(nonce))])
            row = orders.ledger(key, contract)
            assert row["amount"] == 10000 and row["fee"] == 0 and row["version"] == 2
            assert row["owner"].address == owner and row["buyer"].address == buyer
            assert row["status"] == expected

        args = ["--owner", owner, "--id", "2", "--amount", "10000"]
        if not resume or dispute:
            call("avbuyer", "hire", *args)
        state(0)
        reject("avbuyer", "hire", *args)
        reject("avbuyer", "deliver")
        call("avdelivery", "deliver")
        state(3)
        reject("avbuyer", "finalize")
        if dispute:
            call("avbuyer", "dispute")
            state(4)
            reject("avbuyer", "resolve", "--refund")
            call("avresolver", "resolve", "--refund")
            state(2)
        else:
            call("avbuyer", "accept")
            state(1)
        reject("avbuyer", "accept")
        print("Verified terminal payout", nonce, flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--isolated-testnet-escrow", required=True)
    parser.add_argument("--resume-funded")
    args = parser.parse_args()
    exercise(args.isolated_testnet_escrow, args.resume_funded)
