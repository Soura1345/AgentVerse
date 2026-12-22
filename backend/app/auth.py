"""Testnet SEP-10 authentication for classic Stellar accounts."""
import hashlib
import os
import re
import secrets
import time
from dataclasses import dataclass
from typing import Literal

import httpx
import jwt
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, ConfigDict, Field
from stellar_sdk import Keypair, Network, StrKey, TransactionEnvelope
from stellar_sdk.sep.ed25519_public_key_signer import Ed25519PublicKeySigner
from stellar_sdk.sep.stellar_web_authentication import (
    build_challenge_transaction, read_challenge_transaction,
    verify_challenge_transaction_threshold,
)

from app import orders
from app.storage import database, reserve, transaction

PASSPHRASE = Network.TESTNET_NETWORK_PASSPHRASE
NETWORK = "testnet"
COOKIE = "__Host-av-session"
CHALLENGE_SECONDS = 180
SESSION_SECONDS = 900


@dataclass(frozen=True)
class Config:
    home: str
    web: str
    signer: Keypair

    @property
    def origin(self):
        return "https://" + self.web


def config():
    home = os.getenv("SEP10_HOME_DOMAIN", "")
    web = os.getenv("SEP10_WEB_AUTH_DOMAIN", "")
    try:
        signer = Keypair.from_secret(os.environ["SEP10_SIGNING_SEED"])
        if signer.public_key in (orders.PUBLISHER, os.getenv("DEPLOYER_PUBLIC_KEY")):
            raise ValueError
        if not all(re.fullmatch(r"[a-z0-9.-]+(:[0-9]{1,5})?", d) for d in (home, web)):
            raise ValueError
        if len(home) > 59 or len(web) > 64:
            raise ValueError
    except (KeyError, ValueError, TypeError):
        raise HTTPException(503, "Wallet sign-in is not configured.") from None
    return Config(home, web, signer)


router = APIRouter(prefix="/auth")


def metadata():
    cfg = config()
    return PlainTextResponse(
        f'SIGNING_KEY="{cfg.signer.public_key}"\n'
        f'NETWORK_PASSPHRASE="{PASSPHRASE}"\n'
        f'WEB_AUTH_ENDPOINT="{cfg.origin}/api/auth/challenge"\n',
        headers={"Access-Control-Allow-Origin": "*", "Cache-Control": "no-cache"},
    )


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


@router.get("/challenge")
def challenge(account: str, home_domain: str | None = None):
    cfg = config()
    if not StrKey.is_valid_ed25519_public_key(account) or account == cfg.signer.public_key:
        raise HTTPException(400, "Use a classic Stellar G account.")
    if home_domain is not None and home_domain != cfg.home:
        raise HTTPException(400, "Incorrect home domain.")
    with database(orders.DB) as db:
        reserve(db, "auth:challenge", 60, 120)
        now = int(time.time())
        db.execute("DELETE FROM auth_challenges WHERE expires_at<=?", (now,))
        db.execute("DELETE FROM auth_sessions WHERE expires_at<=?", (now,))
        xdr = build_challenge_transaction(cfg.signer.secret, account, cfg.home, cfg.web,
                                          PASSPHRASE, timeout=CHALLENGE_SECONDS)
        envelope = TransactionEnvelope.from_xdr(xdr, PASSPHRASE)
        expires = envelope.transaction.preconditions.time_bounds.max_time
        db.execute("INSERT INTO auth_challenges (tx_hash,account,expires_at) VALUES (?,?,?)",
                   (envelope.hash_hex(), account, expires))
    return {"transaction": xdr, "network_passphrase": PASSPHRASE}


def authority(account):
    try:
        response = httpx.get("https://horizon-testnet.stellar.org/accounts/" + account, timeout=5)
        if response.status_code == 404:
            raise HTTPException(401, "Fund your account on Stellar Testnet first.")
        response.raise_for_status()
        data = response.json()
        if data["account_id"] != account:
            raise ValueError
        signers = [Ed25519PublicKeySigner(s["key"], s["weight"]) for s in data["signers"]
                   if s["type"] == "ed25519_public_key" and s["weight"] > 0]
        return max(1, data["thresholds"]["med_threshold"]), signers
    except (httpx.HTTPError, KeyError, ValueError, TypeError):
        raise HTTPException(503, "Cannot check Testnet account signers.") from None


def rejected():
    return HTTPException(401, "Invalid, expired or already used sign-in request.")


def validate(xdr, cfg):
    args = (xdr, cfg.signer.public_key, cfg.home, cfg.web, PASSPHRASE)
    try:
        parsed = read_challenge_transaction(*args)
        account = parsed.client_account_id
        tx_hash = parsed.transaction.hash_hex()
        bounds = parsed.transaction.transaction.preconditions.time_bounds
        if not bounds.min_time <= time.time() < bounds.max_time:
            raise ValueError
    except Exception:
        raise rejected() from None
    with database(orders.DB) as db:
        found = db.execute("""SELECT 1 FROM auth_challenges
            WHERE tx_hash=? AND account=? AND expires_at>?""",
            (tx_hash, account, int(time.time()))).fetchone()
        if not found:
            raise rejected()
        reserve(db, "auth:verify", 60, 120)
    threshold, signers = authority(account)
    try:
        verify_challenge_transaction_threshold(*args, threshold, signers)
    except Exception:
        raise rejected() from None
    return account, tx_hash


def consume(db, account, tx_hash):
    result = db.execute("""DELETE FROM auth_challenges
        WHERE tx_hash=? AND account=? AND expires_at>?""", (tx_hash, account, int(time.time())))
    if result.rowcount != 1:
        raise rejected()


class Signed(BaseModel):
    transaction: str = Field(min_length=1, max_length=8192)


@router.post("/challenge")
async def client_token(request: Request):
    """Standard WEB_AUTH_ENDPOINT for external clients. Never sets browser cookies."""
    if request.headers.get("content-type", "").startswith("application/x-www-form-urlencoded"):
        payload = await request.form()
    else:
        try:
            payload = await request.json()
        except ValueError:
            raise HTTPException(400, "Expected a signed transaction.") from None
    try:
        signed = Signed.model_validate(payload)
    except ValueError:
        raise HTTPException(400, "Expected a signed transaction.") from None
    return await run_in_threadpool(issue_token, signed)


def issue_token(signed):
    cfg = config()
    account, tx_hash = validate(signed.transaction, cfg)
    now = int(time.time())
    token = jwt.encode({"iss": cfg.origin, "sub": account, "iat": now,
                        "exp": now + SESSION_SECONDS, "jti": tx_hash},
                       Ed25519PrivateKey.from_private_bytes(cfg.signer.raw_secret_key()),
                       algorithm="EdDSA")
    with database(orders.DB) as db:
        consume(db, account, tx_hash)
    return {"token": token}


def browser_origin(request: Request):
    cfg = config()
    if request.headers.get("origin") != cfg.origin:
        raise HTTPException(403, "Invalid request origin.")
    return cfg


def cookie_hash(request):
    return digest(request.cookies.get(COOKIE, ""))


@router.post("/verify")
def verify(signed: Signed, request: Request, response: Response):
    cfg = browser_origin(request)
    if request.headers.get("X-AV-Signin") != "1":
        raise HTTPException(403, "Missing sign-in header.")
    account, tx_hash = validate(signed.transaction, cfg)
    token = secrets.token_urlsafe(32)
    csrf = secrets.token_urlsafe(32)
    expires = int(time.time()) + SESSION_SECONDS
    with database(orders.DB) as db, transaction(db):
        consume(db, account, tx_hash)
        db.execute("""INSERT INTO wallet_profiles (network,account) VALUES (?,?)
                      ON CONFLICT (network,account) DO NOTHING""", (NETWORK, account))
        db.execute("DELETE FROM auth_sessions WHERE token_hash=?", (cookie_hash(request),))
        db.execute("""INSERT INTO auth_sessions (token_hash,network,account,origin,csrf,expires_at)
                      VALUES (?,?,?,?,?,?)""", (digest(token), NETWORK, account, cfg.origin, csrf, expires))
        result = lookup(db, token, cfg)
    response.set_cookie(COOKIE, token, max_age=SESSION_SECONDS, secure=True,
                        httponly=True, samesite="strict", path="/")
    return result


def lookup(db, token, cfg):
    row = db.execute("""SELECT s.network,s.account,s.csrf,s.expires_at,p.display_name,p.avatar
        FROM auth_sessions s JOIN wallet_profiles p USING (network,account)
        WHERE s.token_hash=? AND s.network=? AND s.origin=? AND s.expires_at>?""",
        (digest(token), NETWORK, cfg.origin, int(time.time()))).fetchone()
    if not row:
        raise HTTPException(401, "Sign in with your wallet.")
    return dict(row)


@router.get("/session")
def session(request: Request):
    token = request.cookies.get(COOKIE)
    if not token:
        raise HTTPException(401, "Sign in with your wallet.")
    with database(orders.DB) as db:
        return lookup(db, token, config())


def authenticated(db, request):
    cfg = browser_origin(request)
    identity = lookup(db, request.cookies.get(COOKIE, ""), cfg)
    if not secrets.compare_digest(identity["csrf"].encode(), request.headers.get("X-CSRF-Token", "").encode()):
        raise HTTPException(403, "Invalid CSRF token.")
    return identity


@router.post("/logout")
def logout(request: Request, response: Response):
    with database(orders.DB) as db:
        authenticated(db, request)
        db.execute("DELETE FROM auth_sessions WHERE token_hash=?", (cookie_hash(request),))
    response.delete_cookie(COOKIE, secure=True, httponly=True, samesite="strict", path="/")
    return {"signed_out": True}


class Profile(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    display_name: str = Field(default="", max_length=48)
    avatar: Literal["", "🌙", "🪐", "🚀", "⭐"] = ""


@router.post("/profile")
def profile(update: Profile, request: Request):
    with database(orders.DB) as db:
        identity = authenticated(db, request)
        db.execute("""UPDATE wallet_profiles SET display_name=?,avatar=?
                      WHERE network=? AND account=?""",
                   (update.display_name, update.avatar, NETWORK, identity["account"]))
    return {**identity, **update.model_dump()}
