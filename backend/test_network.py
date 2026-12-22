from dataclasses import replace
from unittest.mock import Mock
from stellar_sdk import Keypair, StrKey
from app.network import TESTNET, MAINNET, configure, verify


def reject(fn):
    try:
        fn()
    except (RuntimeError, ValueError):
        return
    raise AssertionError("Mixed deployment accepted")


assert configure({}) == TESTNET
registry = StrKey.encode_contract(bytes(range(32)))
publisher = Keypair.random().public_key
env = dict(
    APP_ENV="production",
    STELLAR_NETWORK="testnet",
    REGISTRY_ID=registry,
    AGENT_PUBLISHER=publisher,
    DATABASE_URL="isolated",
    TESTNET_DEPLOYMENT=f"{registry}|{publisher}|",
)
chain = configure(env)
for override in [
    dict(STELLAR_NETWORK="mainnet"),
    dict(RPC_URL=MAINNET.rpc),
    dict(NATIVE_ASSET_ID=MAINNET.asset),
    dict(NETWORK_PASSPHRASE=MAINNET.passphrase),
    dict(REGISTRY_ID=MAINNET.asset),
    dict(AGENT_PUBLISHER=Keypair.random().public_key),
    dict(ESCROW_V2_ID=registry),
    dict(VERCEL_ENV="preview"),
]:
    reject(lambda: configure({**env, **override}))
rpc = Mock()
rpc.get_network.return_value.passphrase = MAINNET.passphrase
reject(lambda: verify(rpc, chain))
rpc.get_network.return_value.passphrase = TESTNET.passphrase
reject(lambda: verify(rpc, replace(chain, asset=MAINNET.asset)))
rpc.get_contract_data.assert_not_called()
print("PASS isolated networks and deployment checks")
