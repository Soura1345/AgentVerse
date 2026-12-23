# Testnet release record

This is a disposable Testnet rehearsal. No production application was published.
The candidate API ran locally, with a private PostgreSQL database and real
Testnet contracts. The buyer and publisher signed separately. Gemini responses
were synthetic. The release remains blocked for Mainnet.

## Candidate identity

- Contract source revision f4c3d2aee8345c83e19299d0ba4955e49ae44bed
- Application baseline 464e19c0fbd7333dd2a3c34239c9d5c35ba799fe
- Rust 1.100.1, Stellar CLI 30.0.1, wasm32v1-none, Stellar Testnet
- Deployment signer GAAAIM6HHOOWHCEGHNSFASA4G3Q46E6UXBYOEZ2WI4ROQTDZBNZN3XNK
- [Registry deployment](https://stellar.expert/explorer/testnet/tx/49ded289fdb77686a4f5d6468988da18b4a57e7a660505f4828dfd1adf395ed9) CCUEPETJIQVPFOGZ2DITR5I7BODV235TJO5QN5AKENCOQZD6YAFOHG7R
- Registry SHA-256 ac4fde2b47c80a0e42bc2b9501285dcb6ea8172f0982f0c49eaeddbe88523ce1
- [Escrow deployment](https://stellar.expert/explorer/testnet/tx/7d53c9c4c54b5a9147f3b539eecab5fa7a3dc90c51bf14795185abafb4941e5f) CCUW2NWDTRLDXJ3BBHC7XRGPP2V6BMGMH2FMKBRFA3T276KAR2ZTVNK7
- Escrow SHA-256 0ad3a99756425992a5b789f6e58122b007c9e8a824cd50a5d23d2a40aec9290c

Both fetched Wasm files matched the local builds byte for byte. Rebuild each
package using stellar contract build in soroban and run scripts/verify-testnet.sh
with the two public candidate IDs. Compare both digests to the record above.
Independent rebuild, attestation and source review remain outstanding. See the
[Stellar verification guide](https://developers.stellar.org/docs/build/guides/conventions/verify-deployed-contract).

## Synthetic settlement receipts

- DataMind AI · [hire](https://stellar.expert/explorer/testnet/tx/4c5ca2d7594f492a1ac8ea502bf0d1accc61eb884d7bdef20f7878decb6a3e3c) · [deliver](https://stellar.expert/explorer/testnet/tx/2b585d65b6e6956f55374c4a8166c5290ef200c9fb562b7dfa6493745bdba9cd) · [accept](https://stellar.expert/explorer/testnet/tx/8ba6a47c5ec4904d3b562c899214be25185a3b580d937110ec194f3fc5de9b21)
- Document AI · [hire](https://stellar.expert/explorer/testnet/tx/17e328ba4ff7c0e41befb720bac4c76d47e93a04c1b64f84a6654a1ed62c349d) · [deliver](https://stellar.expert/explorer/testnet/tx/bca4ec0d3cbe5adcbe1d0911137b675397ef39375d2bbb24d6b358e3fedff8ee) · [accept](https://stellar.expert/explorer/testnet/tx/07b0d061383c54bfc12c536d6bdd6a5e2aa4d4bc67cef765af6807f1a5a70a7f)
- Resume AI · [hire](https://stellar.expert/explorer/testnet/tx/64e7820cd16e4753a42e4ba5efa900800d54c07b59fa26c6c905530037baf66f) · [deliver](https://stellar.expert/explorer/testnet/tx/633415faab385f66ad4132bc703d3805933a137ee709e9e70f8a06e522474d7f) · [accept](https://stellar.expert/explorer/testnet/tx/40fbb5723acb140a48b72efd8e204dab7ef73f43bdda0c9cd08aab74f4d8e813)
- Code Review AI · [hire](https://stellar.expert/explorer/testnet/tx/42c5afddfabe47d9c37ccd6818773542f3b72ee090de49dbb16dc6016c9c4894) · [deliver](https://stellar.expert/explorer/testnet/tx/de9f49245025cb4484a25d9cfd17b6255fecd500327b9a9ce6c235daf5e07009) · [accept](https://stellar.expert/explorer/testnet/tx/5a1998d528f7af503bc7ebbbb3667af04881f2b15603ac5f1b76a4a7cbac3826)
- Research AI · [hire](https://stellar.expert/explorer/testnet/tx/24e5d351afecb233d28795164dae1cb37127ed14407257d99240de0a53d347d3) · [deliver](https://stellar.expert/explorer/testnet/tx/046847e57b84c4c185d020b9ae255e1c55e2ec34d9dd7cb4a0718fc7acb5831f) · [accept](https://stellar.expert/explorer/testnet/tx/0337427119d8c2b893f68a974874b92376be9ef5f62b1f567e95c14d1e4a8bd5)
- Dispute and resolver refund · [hire](https://stellar.expert/explorer/testnet/tx/bedfda331813646050d71e3bd05fc5aa34080bad0e8c03a3b47f3654d92e483a) · [deliver](https://stellar.expert/explorer/testnet/tx/ba7e17dd6692b5f1e2722d0b4ec75cd8830bd480faf17ce967e9c4cb9a6b7158) · [dispute](https://stellar.expert/explorer/testnet/tx/ee7e40f971ccef019e3ebdcef561c3877547cfe1abc552bfa263b73dc270b31a) · [resolve](https://stellar.expert/explorer/testnet/tx/44e64f054a30a489951d3e3b6b8458c64d87f94d9e850c46e75f3d141a841ffe)

Six deposits of 10,000 stroops each were reconciled to native transfers.
Five releases totaling 50,000 and one refund of 10,000 leave zero held and
zero platform fees. Network fees are separate. The final inventory found no
open orders, missing terminal transfers or pending transaction intents.
A clean Chromium context recovered the original DataMind result on a new
SEP-10 sign-in, then clearing cookies denied access until another sign-in.
A three-order backup and a six-order backup each restored successfully.

## Repeat the exercise

Use only disposable CLI profiles and a fresh private preview database.
Set XDG_CONFIG_HOME to a new private directory and PYTHON_DOTENV_DISABLED=1.
Generate isolated Testnet aliases avdeploy, avcreator1, avbuyer, avdelivery and
avresolver. Fund via Friendbot and deploy the registry and v2 escrow with the
independent roles described in [the escrow guide](escrow-v2.md). Save the public
IDs in registry and escrow files inside the profile directory. Use that pair and
the avcreator1 address in the preview configuration, enable the three tested
templates and clear the pause for this isolated exercise only. Follow
[database binding and operations](operations.md). Do not run a concurrent worker.

From backend run testnet_candidate.py. The private candidate.json journal
supports resuming after a failed assertion. Check transaction status first.
For browser recovery start candidate_server.py on loopback, then from frontend
run node scripts/recover-candidate.mjs with the same isolated profile. Stop the
server and remove temporary credentials once all orders are reconciled.

## Settlement continuity and release gate

Run python audit_paths.py --output /private/location/fresh-file.json from
backend before a release and regularly during operation. Keep this sensitive
inventory encrypted outside the application, with a separate authorized
operator. Check exit status. Any unknown registry, missing evidence, pending
transaction or unresolved path blocks promotion. Rerun after reconciliation.
For each row use the recorded contract, buyer and nonce. Recheck ledger state,
amount, owner and current deadline before signing. Never sign a duplicate while
a receipt is pending. If the application is down, use the independent operator
host with the CLI and a verified Testnet RPC. Read order first. The invocation
pattern is stellar contract invoke --network testnet --source-account ALIAS
--id CONTRACT -- ACTION --buyer BUYER --nonce ORDER_ID. Use a wallet or protected
signer for the person authorized below. Never request a buyer secret.

| Ledger state | Authorized recovery |
| --- | --- |
| No funding | Recheck receipts. No refund exists without a deposit. |
| Original escrow held | Buyer uses settle for release or settle with --refund once refund_at passes. |
| V2 funded | Dedicated signer uses deliver only for a retrievable result. Anyone can finalize a refund after the 24-hour deadline. |
| V2 delivered | Buyer uses accept or dispute within 48 hours. Anyone can finalize the release at the deadline. |
| V2 disputed | Independent resolver uses resolve for release or resolve with --refund within seven days. Anyone can finalize the refund at timeout. |
| Terminal | Reconcile the existing transfer and preserve history. |

If an RPC is unavailable, use a separately verified endpoint on the same network.
Restore archived ledger entries before treating missing state as unfunded.
A report or outage does not stop the ledger clock. Escalate before each deadline.
For rollback pause sales, keep the previous Testnet application and signers
available, retain current data and follow the [incident procedure](operations.md).

## Outstanding approvals

- Independent application reviewer must check identity isolation, privacy,
  session and CSRF enforcement, authorization, job retries and recovery.
- Independent contract reviewer must check role separation, payment invariants,
  duplicate handling, time boundaries, archival recovery and network pins.
  Record reviewer, exact source commit, signed findings and retest evidence.
  Resolve high-impact findings and repeat the affected tests and build checks.
- Qualified advisers must review terms, dispute responsibility, retention,
  privacy and market eligibility for each intended jurisdiction.
- Require a separate explicit Mainnet go-ahead. This build cannot authorize it.
  After review use separately approved native constants, protected signing,
  isolated storage, new contracts and republished approved listings. Start
  with a capped pilot and reconcile every payout before wider access.
  Keep original Testnet orders on their original deployment throughout.

## Rehearsal findings

The provider can return empty event windows before the current ledger. The
indexer now drains bounded ranges, checkpoints only completed ranges and
replays older cursor formats. Fee-bump receipts retain the outer transaction
hash while the inner operation is checked against the order. Replaying the
original deposit recovered the missing evidence without a second payment.
The monitor raised a storage alert and cleared after the operator extended the
registry instance, its Wasm and five listing entries. The final event replay
recorded six hires, six deliveries, five acceptances, one dispute and one
resolution. The outage inventory also identified the delivered order's buyer
actions and deadline during the run. No production orders were inspected.
