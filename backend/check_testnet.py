"""Opt-in Testnet CSV or PDF purchase using a new, ephemeral Friendbot-funded buyer."""
import sys
import time
from decimal import Decimal
from pathlib import Path

import httpx
from fastapi.testclient import TestClient
from stellar_sdk import Keypair, Network, SorobanServer, TransactionBuilder, scval

from app.main import app
from app.orders import REGISTRY, PUBLISHER


def balance():
    response = httpx.get(f"https://horizon-testnet.stellar.org/accounts/{PUBLISHER}", timeout=20)
    response.raise_for_status()
    return next(Decimal(b["balance"]) for b in response.json()["balances"] if b["asset_type"] == "native")


def purchase():
    pdf = "--pdf" in sys.argv
    agent, price = (3, 3) if pdf else (2, 10)
    amount = price * 10**7
    upload = (("sample.pdf", Path(__file__).with_name("sample.pdf").read_bytes())
              if pdf else ("test.csv", b"value\n10\n20\n"))
    client = (httpx.Client(base_url="https://agentverse-lake.vercel.app", timeout=60)
              if "--live" in sys.argv else TestClient(app))
    listings = client.get("/api/agents")
    listings.raise_for_status()
    print(listings.json())
    assert REGISTRY and any(a["registry"] == REGISTRY and a["owner"] == PUBLISHER and a["agent"] == agent and a["active"] and a["amount"] == str(amount)
                            for a in listings.json())
    buyer = Keypair.random()
    address = buyer.public_key
    httpx.get("https://friendbot.stellar.org/", params={"addr": address}, timeout=45).raise_for_status()
    created = client.post("/api/orders", data={"agent": agent, "amount": str(amount), "buyer": address,
                                "question": "How much does DataMind AI cost?" if pdf else ""},
                          files={"file": upload})
    created.raise_for_status()

    def action(name):
        response = client.post("/api/orders/" + name,
                               headers={"Authorization": "Bearer " + created.json()["secret"]})
        response.raise_for_status()
        return response.json()

    nonce = bytes.fromhex(action("status")["id"])
    args = [scval.to_address(address), scval.to_bytes(nonce)]

    def invoke(method, extra):
        with SorobanServer("https://soroban-testnet.stellar.org") as server:
            tx = (TransactionBuilder(server.load_account(address), Network.TESTNET_NETWORK_PASSPHRASE, 100)
                  .append_invoke_contract_function_op(REGISTRY, method, args + extra)
                  .set_timeout(120).build())
            prepared = server.prepare_transaction(tx)
            prepared.sign(buyer)
            result = server.send_transaction(prepared)
            print(method, result.hash, result.status)
            for _ in range(30):
                time.sleep(2)
                status = server.get_transaction(result.hash).status.value
                if status == "SUCCESS":
                    return
                assert status == "NOT_FOUND", status
            raise TimeoutError(result.hash)

    before = balance()
    invoke("hire", [scval.to_address(PUBLISHER), scval.to_uint32(agent), scval.to_int128(amount)])
    assert action("status")["status"] == "Funded"
    ready = action("run")
    assert ready["status"] == "Ready" and ("10" if pdf else "mean 15") in ready["answer"], ready
    print(ready["answer"][:200])
    invoke("settle", [scval.to_bool(False)])
    assert action("status")["status"] == "Released"
    for _ in range(10):
        if balance() - before == price:
            print(f"PASS: publisher received {price} Testnet XLM")
            return
        time.sleep(2)
    raise AssertionError("Check publisher balance and concurrent transfers")


if __name__ == "__main__":
    purchase()
