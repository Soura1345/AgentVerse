> **Version note** — This guide describes the original registry. For new installations,
> use [operations](operations.md) to seed and verify listings and
> [escrow v2](escrow-v2.md) for the new settlement policy. Testnet purchases
> now require wallet sign-in and a running worker.

# Agent registry on Stellar Testnet

The creator studio saves drafts in browser storage, separately for each connected address and for guests. Anyone with access to the same browser profile can read them. Wallet connection supplies an address. Only a signed transaction can change a registry entry.

## Verify the contract

From the project root with Rust, the wasm32v1-none target and Stellar CLI installed, run

```sh
cd soroban
cargo test -p agent-registry
stellar contract build --package agent-registry
```

## Enable publishing

Use a funded Testnet identity you control. Replace ACCOUNT with its Stellar CLI alias. Deploying submits a Testnet transaction.

```sh
stellar contract deploy --wasm target/wasm32v1-none/release/agent_registry.wasm --source-account ACCOUNT --network testnet
```

Set `NEXT_PUBLIC_REGISTRY_ID` in `frontend/.env.local` to the returned contract ID and restart Next.js. Only use a trusted deployment of this contract. No private key belongs in the browser configuration.

1. Connect a funded Testnet wallet and open **Creator studio**.
2. Save a name, numeric ID and XLM price. Reusing the same ID under the same address updates the existing record. Clear **Active listing** to mark it inactive.
3. Choose **Publish to Testnet**. Verify the network, contract, arguments and fee in your wallet before signing.
4. The app simulates the call, requests the signature, submits to Stellar RPC and polls for confirmation. If confirmation is pending, check the hash before submitting again.

To read back listing 1, substitute the deployment ID and the publisher's public address.

```sh
stellar contract invoke --id CONTRACT_ID --network testnet --source-account ACCOUNT -- get --owner PUBLIC_ADDRESS --id 1
```

The contract requires publisher authorization and stores name, positive price in stroops and availability under the publisher and ID. No document data goes on-chain.

## Enable shared Testnet escrow

Deploy the current build with the commands above. Older publish-only contracts lack the hire and settle methods. Set these public identifiers and restart both servers.

| File | Setting | Value |
| --- | --- | --- |
| `frontend/.env.local` | `NEXT_PUBLIC_REGISTRY_ID` | Deployed contract ID |
| `backend/.env` | `REGISTRY_ID` | Same contract ID |
| `backend/.env` | `AGENT_PUBLISHER` | Publisher wallet public address beginning with G |

Use Creator studio with that publisher to publish active **DataMind AI** under ID **2** and **Document AI** under ID **3**. The IDs select the CSV and PDF handlers respectively. The registry supplies names, prices and availability. To return to simulated payments, unset all three values and restart.

Connect a funded buyer wallet, hire either agent and create an order. Check the publisher and amount before signing **Fund escrow**. The hire transaction checks the active listing and exact price, then transfers native Testnet XLM into the contract. FastAPI checks the buyer, order nonce, publisher, agent and amount against persistent contract data before processing. If confirmation is delayed, refresh the task and select **Run agent** once funded.

Review the output, then sign **Release** to pay the publisher. Failed jobs can be retried against the same deposit. The buyer can refund any unreleased deposit after one hour, even after receiving output. Demo mode allows immediate refunds for failed jobs. This prototype has no dispute arbitration, automatic payout or storage renewal. Keep it on Testnet.

The order nonce is the SHA-256 digest of the browser's bearer token. Only the digest and payment details go on-chain. Retain the browser data and local database for task recovery. Network fees are separate from the listed price.

## Public Testnet deployment

[AgentVerse](https://agentverse-lake.vercel.app/) uses the same-origin Vercel routes in the root `vercel.json`. Leave `NEXT_PUBLIC_API_URL` unset for this setup.

- [Registry deployment](https://stellar.expert/explorer/testnet/tx/79dba31031fc68581b00a51af809443a13bfa3524bfba7d0f146309304c880d1) · `CAVMQR2IDLCZQJYETW52ZXSHZOSVWLUJXFPBFTBY2OJLXPBHOL35NTWE`
- Publisher · `GDVNFNIHGNPOKUZBEBCIKBY4M5DQ6S6YG7JT2DU35CGDZEJ53JTG7Y63`
- [DataMind AI, ID 2, 10 XLM](https://stellar.expert/explorer/testnet/tx/3f7e92a1523b528ea81095c4df5795e827196ab7b449441ef29dace7b38a7694)
- [Document AI, ID 3, 3 XLM](https://stellar.expert/explorer/testnet/tx/08fbda7b2ce3b44f7a4c36e7d960ec6ac1e8f4b06615b0ef7952788a8bdb1308)

Set `NEXT_PUBLIC_REGISTRY_ID` at build time and `REGISTRY_ID`, `AGENT_PUBLISHER`, `DATABASE_URL`, `GEMINI_API_KEY` and `GEMINI_MODEL` in the production project. Use the pooled PostgreSQL URL. Run [database migrations](migrations.md) with a separate schema owner before starting the API. The runtime role only needs schema usage and data access. SQLite stays local and its data is never uploaded automatically. Vercel production disables simulated payments. The old publish-only registry variables are unused.

Check `/api/health` for process health, `/api/ready` for database access and configuration, and `/api/agents` for live listing reads. Readiness reports whether a Gemini key is present. A successful PDF order is needed to verify model access.

The public beta uses shared PostgreSQL limits of 15 uploads per minute, 64 MiB per UTC day and 25 PDF run attempts per UTC day. The web form caps uploads at 4 MiB. Uploads are cleared on success, settlement or when a later upload triggers cleanup after 24 hours. Running jobs are excluded from cleanup. Results and filenames persist. Use synthetic data. Order access and submitted transaction links are stored in the buyer's browser.

### Repeat the Testnet CSV check

Run `cd backend` and then `.venv/bin/python check_testnet.py --live` with the registry and publisher configured in `backend/.env`. This generates an ephemeral buyer, uses Friendbot, submits a 10 Testnet XLM purchase and releases payment after verifying a CSV mean. Omitting `--live` uses local FastAPI but still signs real Testnet transactions. The script never saves the buyer's secret, so an interrupted order cannot be recovered by this script.

For offline tests use `.venv/bin/python test_orders.py`. Set `TEST_DATABASE_URL` only to a disposable PostgreSQL database for integration tests.

### Public purchase evidence

The public FastAPI deployment processed both purchases with separate SDK-signed Testnet buyers. Publisher balance changes were checked after settlement.

| Service | Escrow | Release | Verified result |
| --- | --- | --- | --- |
| DataMind AI | [Fund](https://stellar.expert/explorer/testnet/tx/35f22a40a1b08a128eac0a85c29dcb4056601d3f6cb2c20698f697fed5215e40) | [Release](https://stellar.expert/explorer/testnet/tx/5f0308b610d21276666d842a263504b29ed03eb49bb74fb88b39332218dae6e7) | Mean of 10 and 20 was 15. Publisher received 10 Testnet XLM. |
| Document AI | [Fund](https://stellar.expert/explorer/testnet/tx/b5d4a2ebcc570aacad0129ab1fc2af6ce28e6e096354d930ba96baa3c06498c0) | [Release](https://stellar.expert/explorer/testnet/tx/143cc462579851fb610549667ef078fdee51ba170b96de810bfcc69446a41e25) | Gemini cited page 2 for the 10 XLM sample price. Publisher received 3 Testnet XLM. |

Use `--live --pdf` for the second check. This sends the bundled sample PDF text to Gemini and can consume paid API quota.
