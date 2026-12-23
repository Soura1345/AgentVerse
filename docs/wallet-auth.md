# Wallet authentication

## Local HTTPS development

Install the locked Python requirements and frontend dependencies as in the
[quick start](../README.md#quick-start). Start the isolated API from the repo root.

```sh
cd backend
.venv/bin/python dev_auth.py
```

The server creates a dedicated, unfunded authentication key in memory and
migrates a temporary SQLite database. Restarting it clears local profiles and
sessions. It uses the real Testnet Horizon service to check account signers.
Payments are simulated. In a second terminal, start Next.js with HTTPS.

```sh
cd frontend
NEXT_PUBLIC_API_URL=http://127.0.0.1:8018 NEXT_PUBLIC_REGISTRY_ID='' NEXT_PUBLIC_SEP10_HOME_DOMAIN=localhost:3001 npm run dev -- --experimental-https --hostname localhost --port 3001
```

Use a trusted local development certificate. Visit `https://localhost:3001`,
connect a funded Testnet G account and choose **Sign in with wallet**. Review
the two manage-data operations for the home and web authentication domains.
Never enter a wallet seed. Signing in costs no XLM. A wallet must report its
active network to sign in. The UI checks wallet kit change events, rechecks
the network on focus and every 15 seconds, and checks the live account for
Varial. Other adapters must report address changes through the wallet kit.
Server revocation needs a working connection. The absolute session lifetime
is 15 minutes.

## Deployment

1. Provision a dedicated Stellar Ed25519 key in the backend secret manager.
   Keep it unfunded and separate from publisher, deployment, escrow and user
   keys. Set `SEP10_SIGNING_SEED` only on the backend. Set
   `DEPLOYER_PUBLIC_KEY` to the deployment account's G address for the reuse
   check. The publisher check uses `AGENT_PUBLISHER`. Never expose the seed
   to the frontend, logs, pull requests or the repository.
2. Set `SEP10_HOME_DOMAIN` and `SEP10_WEB_AUTH_DOMAIN` to the public HTTPS
   host without a scheme or path. Use the same host for the UI and auth API.
   If the home domain differs, publish the same metadata on that host and set
   `NEXT_PUBLIC_SEP10_HOME_DOMAIN` at build time. The network is fixed to Testnet.
3. Follow the [backup and migration procedure](migrations.md). Run
   `.venv/bin/python migrate.py --postgres` with the target's direct
   `DATABASE_URL`. Grant runtime data access to the three new tables. Apply
   migration 004 before enabling sign-in.
4. Serve HTTPS only. Terminate TLS at a trusted proxy and forward the correct
   scheme. Route `/.well-known/stellar.toml` and `/api/auth/*` to FastAPI,
   preserve Origin and Set-Cookie, and disable caching of auth responses.
   Verify the published signing key, network and endpoint. The configured
   domains are fixed and never inferred from a request's Host header.

## Protocol and scope

The browser retrieves the signing key with Stellar's TOML resolver, validates
the [SEP-10](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0010.md)
challenge with the JavaScript SDK and sends the signed envelope only to
`POST /api/auth/verify`. The backend checks the server signature, exact
issued transaction hash, three-minute window, domains and current positive
Ed25519 signer weights against at least the account's medium threshold.
Multi-signature accounts must supply enough signatures in the envelope.
The UI makes one signing request and does not coordinate multiple wallets.

Verification consumes the challenge and rotates the browser session in one
transaction. A Secure, HttpOnly, SameSite=Strict host cookie carries a random
session ID. The database stores its hash. Browser login requires the configured
HTTPS Origin and a custom request header. `GET /api/auth/session` returns
the verified account, profile, expiry and CSRF token. Send that token in
`X-CSRF-Token` with same-origin POST requests to `/api/auth/profile` and
`/api/auth/logout`. Display names and preset avatar icons are optional.
The account and network identify the profile. Profile changes cannot change
either field. See [OWASP session guidance](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).

External clients use GET and POST on the advertised `/api/auth/challenge`
endpoint for a short-lived signed JWT. This exchange does not set a browser
cookie. Testnet orders use the session and CSRF header. Simulated tasks retain separate local tokens. Contract accounts require a future
[SEP-45](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0045.md)
flow with a dedicated web authentication contract, domain-bound authorization
entries, nonce expiry and verification of contract-account authorization
through simulation before issuing a session. C and muxed accounts are rejected
by the current challenge endpoint.

## Offline regression tests

Run `.venv/bin/python test_auth.py` from `backend/` and
`node --test tests/*.test.mjs` plus `npm run test:browser` from `frontend/`.
Use a disposable PostgreSQL database for `TEST_DATABASE_URL`. Browser tests
route a synthetic HTTPS origin to the local proxy, sign with throwaway keys
and replace the Testnet signer lookup in the isolated test server.
