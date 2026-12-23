# Provisional Testnet escrow v2

Use synthetic files and Testnet XLM only. The original registry remains the
listing source and the escrow for existing v1 purchases. No upgrade, fee,
automatic payout or mainnet integration is enabled. Users must sign an action
or a caller must submit a finalization transaction. Network fees are separate.

| State | Before the deadline | At or after the deadline |
| --- | --- | --- |
| Funded | Within 24 h the dedicated delivery account can attest a durable result | Anyone can finalize a full buyer refund |
| Delivered | Within 48 h the buyer may accept or dispute | Anyone can release to the publisher |
| Disputed | Within 7 days the independent resolver can refund or release | Anyone can finalize a full buyer refund |
| Released or refunded | Terminal | Terminal |

Deadline comparisons use ledger seconds. Acceptance also releases after review.
The buyer cannot change a delivered order into a refund without a dispute.
The delivery signer checks recorded availability, not quality. The resolver
reviews private evidence and the purchased listing. Keep communications and
evidence off-chain. A malicious delivery signer could attest a missing result.
A malicious resolver could choose the wrong party. Use independent personnel,
isolated keys, monitoring and a human appeal process before considering real funds.
If the signer is offline the buyer can recover after the delivery deadline.
If the resolver is offline the dispute deadline favors the buyer.

## Operator setup

Build with `stellar contract build --package escrow-v2` in soroban. Deploy
a new instance, passing the existing registry, a dedicated signing account
and a different resolver account as constructor arguments. Use the CLI's
Testnet network throughout. Preserve the original registry configuration.

```sh
stellar contract deploy --network testnet --source-account "$DEPLOYER" \
  --wasm target/wasm32v1-none/release/escrow_v2.wasm -- \
  --registry "$REGISTRY_ID" --delivery "$DELIVERY_ADDRESS" --resolver "$RESOLVER_ADDRESS"
```

Set ESCROW_V2_ID and NEXT_PUBLIC_ESCROW_V2_ID to that new address for the
backend and frontend build. Configure both or neither. The application routes
by each order's recorded registry and version. Complete migrations through
010 and follow [operations](operations.md). Keep signing credentials out of
the API and workers. Run these commands from backend on separate hosts as appropriate.

- Run `python index_events.py` every minute with a single scheduler.
  It stores a cursor, verifies event envelopes and checks live order state.
  The RPC retention window is finite. Archived hashes need another history
  provider when they are no longer available. State recovery never pays again.
- Run `python attest.py --delivery-alias DELIVERY_ALIAS` every minute under
  the delivery identity. It only submits for stored, available results under
  matching funded escrow. Alert on a failure or an approaching deadline.
- The resolver invokes `resolve --buyer BUYER --nonce HEX_ID` using its own
  CLI identity. Add `--refund` for a refund. Omitting it releases payment.
  The public `finalize` method takes only buyer and nonce and computes the payee.
- Run `python maintain_storage.py` daily. Alert on low TTLs, missing entries
  and failed commands. With a separate maintenance identity, use
  `--apply OPERATOR_ALIAS` to extend entries below 220,000 remaining ledgers
  to 300,000. Check network limits before adopting these Testnet thresholds.
  If archived, first verify the key and the original payment in the history
  index. Rehearse `--apply OPERATOR_ALIAS --restore` in isolation. It attempts
  restoration of missing persistent entries. Never recreate or repay a missing
  order. Rerun the read-only audit and reconcile state before reopening controls.
  See [Stellar storage guidance](https://developers.stellar.org/docs/build/guides/archival/keep-data-alive).

## Signed integration

Use an empty private CLI configuration and fresh Testnet aliases avadmin,
avcreator1, avcreator2, avbuyer, avdelivery and avresolver. Fund with Friendbot.
Deploy a fresh original registry and a v2 instance using its address and the
last two public keys. Never point these checks at a shared marketplace. They
publish listings, create synthetic orders and move Testnet XLM.

```sh
python testnet_market.py --isolated-testnet-registry "$REGISTRY_ID"
python testnet_escrow.py --isolated-testnet-escrow "$ESCROW_V2_ID"
python testnet_market.py --isolated-testnet-registry "$REGISTRY_ID" --isolated-testnet-escrow "$ESCROW_V2_ID"
```

The market test uses a temporary database, a fixed buyer session fixture and
mocked Gemini output. Separate recovery tests use real one-use SEP-10 sessions
with synthetic signer weights. The Rust tests advance ledger time locally.

## Isolated rehearsal evidence

These records use disposable accounts. Do not configure the test contracts as production targets.

| Check | Public Testnet transaction |
| --- | --- |
| Separate v2 deployment | [Deployment](https://stellar.expert/explorer/testnet/tx/9be7ac5e9ddd268fdcc40a7e6c0bcddaf7b8dad7e97c433fac1f21ad2b9e9a9d) |
| Buyer accepted | [Release](https://stellar.expert/explorer/testnet/tx/1d5c7e0e80eeb6ef32a52925314dee65afff599456a952e9c0ee2fc9092e0f89) |
| Independent resolution | [Dispute](https://stellar.expert/explorer/testnet/tx/e9ebf44fc4366947571e9d957a14545b8d0aca30b513dbc2f6e12bd93081efb7) and [refund](https://stellar.expert/explorer/testnet/tx/321a0774475b6f4d82b1e55fbb2626d54c0c76737162b454fda132d72305f83a) |
| ID 2 CSV publisher | [10,000 stroops](https://stellar.expert/explorer/testnet/tx/6c7bf15db10f1d9e16ed243a1a408913f49fcd1dd4e7df3191edd01954fd92c3) |
| ID 2 PDF publisher | [20,000 stroops](https://stellar.expert/explorer/testnet/tx/be3b7753690417e071439e5877f1454943385c94c47e007cd1e0e9c39c897cac) |

Replaying the release and dispute flows indexed seven events. The next cursor read
added zero. Live TTL extensions covered the registry instance, code and both
listings. The new escrow already had sufficient lifetime. Recovery of archived
entries was rehearsed using simulated RPC and CLI responses only.
