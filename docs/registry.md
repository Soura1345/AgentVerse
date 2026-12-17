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
