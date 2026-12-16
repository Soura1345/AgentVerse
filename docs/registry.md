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

The contract requires publisher authorization and stores name, positive price in stroops and availability under the publisher and ID. No document data goes on-chain. The catalog still uses sample entries. Indexing, storage renewal, paid execution and escrow remain future work.
