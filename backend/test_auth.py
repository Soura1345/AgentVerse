"""Offline SEP-10 tests with ephemeral keys and a mocked Testnet account record."""
import os
import time
import tomllib
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import httpx
import jwt
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
from fastapi.testclient import TestClient
from stellar_sdk import Keypair, Network, TransactionEnvelope, StrKey

from app import auth, orders
from app.main import app
from migrate import migrate
from test_migrations import isolated_postgres

domain = "wallet.example"
origin = "https://" + domain
headers = {"Origin": origin, "X-AV-Signin": "1"}
server, buyer, wrong, extra = (Keypair.random() for _ in range(4))
account = buyer.public_key


def browser():
    return TestClient(app, base_url=origin)


def challenge(client):
    response = client.get("/api/auth/challenge", params={"account": account})
    assert response.status_code == 200, response.text
    assert response.headers["cache-control"] == "no-store"
    return response.json()["transaction"]


def sign(xdr, *keys, network=auth.PASSPHRASE):
    tx = TransactionEnvelope.from_xdr(xdr, network)
    for key in keys:
        tx.sign(key)
    return tx.to_xdr()


def verify(client, signed, custom=headers):
    return client.post("/api/auth/verify", json={"transaction": signed}, headers=custom)


def run(url=""):
    with TemporaryDirectory() as temp, patch.object(orders, "DB", Path(temp) / "test.db"), \
            patch.dict(os.environ, SEP10_HOME_DOMAIN=domain, SEP10_WEB_AUTH_DOMAIN=domain,
                       SEP10_SIGNING_SEED=server.secret, DATABASE_URL=url, APP_ENV="test",
                       VERCEL="", VERCEL_ENV=""), patch.object(auth.httpx, "get") as horizon:
        if url:
            migrate(url=url)
        else:
            migrate(orders.DB)
        record = {"account_id": account, "thresholds": {"med_threshold": 1},
                  "signers": [{"type": "ed25519_public_key", "key": k.public_key, "weight": 1}
                              for k in (buyer, extra)]}
        horizon.side_effect = lambda *args, **kwargs: httpx.Response(200, json=record, request=httpx.Request("GET", origin))
        first, second = browser(), browser()
        meta = tomllib.loads(first.get("/.well-known/stellar.toml").text)
        assert meta["SIGNING_KEY"] == server.public_key and meta["NETWORK_PASSPHRASE"] == auth.PASSPHRASE
        assert meta["WEB_AUTH_ENDPOINT"] == origin + "/api/auth/challenge"
        assert first.get("/auth/challenge", params={"account": StrKey.encode_contract(bytes(32))}).status_code == 400
        assert first.get("/auth/challenge", params={"account": account, "home_domain": "evil.test"}).status_code == 400
        with patch.dict(os.environ, APP_ENV="production"):
            insecure = TestClient(app, base_url="http://" + domain)
            assert insecure.get("/api/auth/challenge", params={"account": account}).status_code == 403
        with patch.dict(os.environ, DEPLOYER_PUBLIC_KEY=server.public_key):
            assert first.get("/auth/challenge", params={"account": account}).status_code == 503
        with patch.object(orders, "PUBLISHER", server.public_key):
            assert first.get("/auth/challenge", params={"account": account}).status_code == 503
        xdr = challenge(first)
        signed = sign(xdr, buyer)
        altered = TransactionEnvelope.from_xdr(signed, auth.PASSPHRASE)
        altered.transaction.fee += 100
        for invalid in ("malformed", xdr, sign(xdr, wrong), altered.to_xdr(),
                        sign(xdr, buyer, network=Network.PUBLIC_NETWORK_PASSPHRASE)):
            assert verify(first, invalid).status_code == 401
        with patch.dict(os.environ, SEP10_WEB_AUTH_DOMAIN="other.example"):
            assert verify(first, signed, {**headers, "Origin": "https://other.example"}).status_code == 401
        with patch.dict(os.environ, SEP10_HOME_DOMAIN="evil.example"):
            assert verify(first, signed).status_code == 401
        with patch("app.auth.time.time", return_value=time.time() + 181):
            assert verify(first, signed).status_code == 401
        assert verify(first, signed, {"Origin": origin}).status_code == 403
        assert verify(first, signed, {**headers, "Origin": "https://evil.test"}).status_code == 403
        record["thresholds"]["med_threshold"] = 2
        assert verify(first, signed).status_code == 401
        signed = sign(xdr, buyer, extra)
        response = verify(first, signed)
        assert response.status_code == 200, response.text
        cookie = response.headers["set-cookie"].lower()
        assert all(flag in cookie for flag in ("secure", "httponly", "samesite=strict", "path=/"))
        assert verify(second, signed).status_code == 401
        assert second.get("/auth/session").status_code == 401
        identity = first.get("/api/auth/session").json()
        assert identity["account"] == account and identity["network"] == "testnet"
        csrf = {"Origin": origin, "X-CSRF-Token": identity["csrf"]}
        profile = {"display_name": "Orbit", "avatar": "🪐"}
        assert first.post("/auth/profile", json=profile, headers=headers).status_code == 403
        assert first.post("/auth/profile", json={**profile, "account": wrong.public_key}, headers=csrf).status_code == 422
        assert first.post("/auth/profile", json=profile, headers=csrf).json()["display_name"] == "Orbit"
        assert first.post("/auth/logout", headers=headers).status_code == 403
        record["thresholds"]["med_threshold"] = 1
        assert verify(second, sign(challenge(second), buyer)).json()["avatar"] == "🪐"
        old_cookie = first.cookies.get(auth.COOKIE)
        assert first.post("/auth/logout", headers=csrf).status_code == 200
        first.cookies.set(auth.COOKIE, old_cookie)
        assert first.get("/auth/session").status_code == 401
        assert second.get("/auth/session").status_code == 200
        with patch("app.auth.time.time", return_value=time.time() + 901):
            assert second.get("/auth/session").status_code == 401
        race = sign(challenge(first), buyer)
        with ThreadPoolExecutor(2) as pool:
            assert sorted(pool.map(lambda _: verify(browser(), race).status_code, range(2))) == [200, 401]
        native = browser()
        token = native.post("/api/auth/challenge", data={"transaction": sign(challenge(native), buyer)})
        claims = jwt.decode(token.json()["token"], Ed25519PublicKey.from_public_bytes(server.raw_public_key()),
                            algorithms=["EdDSA"], issuer=origin)
        assert claims["sub"] == account and not native.cookies
        assert first.get("/auth/challenge", params={"account": server.public_key}).status_code == 400


if __name__ == "__main__":
    run()
    if os.getenv("TEST_DATABASE_URL"):
        with isolated_postgres(os.environ["TEST_DATABASE_URL"]) as isolated:
            run(isolated)
    print("PASS: challenge validation, threshold, replay race, cookies, CSRF, profiles and logout")
