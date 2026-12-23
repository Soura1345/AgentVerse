"""Single-network process. Public network metadata is informational until a reviewed release."""

from dataclasses import asdict, dataclass
from pathlib import Path
import os
from dotenv import load_dotenv
from stellar_sdk import Network, SorobanServer, StrKey, scval, xdr
from fastapi import HTTPException

load_dotenv(Path(__file__).resolve().parents[1] / ".env")


@dataclass(frozen=True)
class Chain:
    network: str
    passphrase: str
    rpc: str
    horizon: str
    explorer: str
    asset: str
    registry: str = ""
    publisher: str = ""
    escrow: str = ""


MAINNET = Chain(
    "mainnet",
    Network.PUBLIC_NETWORK_PASSPHRASE,
    "https://mainnet.sorobanrpc.com",
    "https://horizon.stellar.org",
    "https://stellar.expert/explorer/public",
    "CAS3J7GYLGXMF6TDJBBYYSE3HQ6BBSMLNUQ34T6TZMYMW2EVH34XOWMA",
)
TESTNET = Chain(
    "testnet",
    Network.TESTNET_NETWORK_PASSPHRASE,
    "https://soroban-testnet.stellar.org",
    "https://horizon-testnet.stellar.org",
    "https://stellar.expert/explorer/testnet",
    "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
)
# Keep the original Testnet pair readable during staged migration.
HASHES = (
    {
        "44e501e439be464112aae780b1e94e68f1006e3493456d0887d13968eb0c6336",
        "ac4fde2b47c80a0e42bc2b9501285dcb6ea8172f0982f0c49eaeddbe88523ce1",
    },
    {
        "475e755d369b7a6fd7db64c9470170cf91c4647d79d09067564ae5a9d6d195d1",
        "0ad3a99756425992a5b789f6e58122b007c9e8a824cd50a5d23d2a40aec9290c",
    },
)


def configure(env):
    from dataclasses import replace

    if env.get("STELLAR_NETWORK", "testnet") != "testnet":
        raise RuntimeError("Only Testnet has an approved deployment.")
    c = replace(
        TESTNET,
        registry=env.get("REGISTRY_ID", ""),
        publisher=env.get("AGENT_PUBLISHER", ""),
        escrow=env.get("ESCROW_V2_ID", ""),
    )
    for k, v in {
        "RPC_URL": c.rpc,
        "HORIZON_URL": c.horizon,
        "NETWORK_PASSPHRASE": c.passphrase,
        "NATIVE_ASSET_ID": c.asset,
        "EXPLORER_URL": c.explorer,
    }.items():
        if env.get(k, v) != v:
            raise RuntimeError("Inconsistent Testnet " + k)
    if c.registry or c.publisher or c.escrow:
        if (
            not StrKey.is_valid_contract(c.registry)
            or not StrKey.is_valid_ed25519_public_key(c.publisher)
            or c.registry in (c.asset, MAINNET.asset)
            or (
                c.escrow
                and (
                    not StrKey.is_valid_contract(c.escrow)
                    or c.escrow in (c.registry, c.asset, MAINNET.asset)
                )
            )
        ):
            raise RuntimeError("Invalid Testnet contract or publisher.")
    if env.get("VERCEL") and env.get("VERCEL_ENV") not in (
        "preview",
        "production",
        "development",
    ):
        raise RuntimeError("Unknown Vercel environment.")
    managed = env.get("VERCEL_ENV") in ("preview", "production") or env.get(
        "APP_ENV"
    ) in ("preview", "production")
    if managed:
        if (
            not env.get("DATABASE_URL")
            or not c.registry
            or env.get("STELLAR_NETWORK") != "testnet"
            or env.get("APP_ENV") != env.get("VERCEL_ENV", env.get("APP_ENV"))
        ):
            raise RuntimeError("Explicit isolated Testnet deployment required.")
        if env.get("TESTNET_DEPLOYMENT") != "|".join(
            [c.registry, c.publisher, c.escrow]
        ):
            raise RuntimeError("Deployment does not match the Testnet allowlist.")
    return c


CHAIN = configure(os.environ)
STAGE = os.getenv("APP_ENV", "development")


def verify(server, chain):
    if (
        chain.network != "testnet"
        or server.get_network().passphrase != chain.passphrase
        or chain.asset != TESTNET.asset
    ):
        raise ValueError("Network mismatch")
    for i, address in enumerate((chain.registry, chain.escrow)):
        if not address:
            continue
        key = xdr.SCVal(xdr.SCValType.SCV_LEDGER_KEY_CONTRACT_INSTANCE)
        row = server.get_contract_data(address, key)
        instance = xdr.LedgerEntryData.from_xdr(row.xdr).contract_data.val.instance
        if instance.executable.wasm_hash.hash.hex() not in HASHES[i]:
            raise ValueError("Unapproved contract")
        if i:
            roles = next(
                scval.to_native(p.val)
                for p in instance.storage.sc_map
                if scval.to_native(p.key) == 0
            )
            if roles["registry"].address != chain.registry:
                raise ValueError("Escrow registry mismatch")
            staff = set(
                os.getenv("MODERATOR_ACCOUNTS", "").split(",")
                + os.getenv("DISPUTE_ACCOUNTS", "").split(",")
            )
            if staff.intersection(
                {roles["delivery"].address, roles["resolver"].address}
            ):
                raise ValueError("Staff signer conflict")


def preflight():
    if CHAIN.registry:
        try:
            with SorobanServer(CHAIN.rpc) as server:
                verify(server, CHAIN)
        except Exception:
            raise HTTPException(
                503,
                "Testnet verification failed. Check deployment and RPC before retrying.",
            ) from None
    return asdict(CHAIN)
