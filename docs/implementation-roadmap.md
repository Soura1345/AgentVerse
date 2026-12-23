# AgentVerse implementation guide

Work in order through steps 1–8. Steps 9–13 can then proceed independently where their data exists. Complete steps 14–16 before handling real payments. These are proposed changes. The current public app runs on Stellar Testnet.

## 1. Isolate development and capture the current behavior

1. From the repository root, create a feature branch and run the checks below. Create a new branch for each later milestone. The current Vercel production branch is main.
2. Use a separate development database, Testnet registry, publisher and test buyer for changes that write data. Leave production credentials, historical order IDs and public registry settings untouched. Use synthetic files.
3. Start the app with `cd frontend && npm run dev`. Record how a guest browses agents and how a buyer funds, runs and releases a task. Keep these as browser regression tests.
4. Create `.github/workflows/ci.yml` with separate frontend, Python and Rust jobs. Install locked dependencies, pin compatible tool versions, and run the offline checks on pull requests. Keep live wallet, Gemini and deployment credentials out of pull-request jobs.

```sh
git switch -c feature/order-recovery
(cd frontend && npm ci && npm run lint && node --test tests/*.test.mjs && npm run build)
(cd backend && .venv/bin/python test_document.py && .venv/bin/python test_orders.py)
(cd soroban && cargo test --locked -p agent-registry && stellar contract build --package agent-registry)
```

Use the existing backend virtual environment or install `backend/requirements.txt` into a fresh one. Run the frontend tests with a Node version supporting native TypeScript stripping, such as the locally tested Node 26. Use a disposable database for TEST_DATABASE_URL.

**Pass when** every check succeeds on a clean branch and an existing buyer can still view their original task.

## 2. Add repeatable database migrations

1. Introduce versioned SQL migrations under `backend/migrations/` and a migration runner. Move schema initialization out of the request path in `backend/app/storage.py` after the migrations are in place. Retain SQLite support for offline tests or move those tests to a disposable PostgreSQL instance.
2. Back up PostgreSQL and rehearse restoring into a separate database. Start with additive changes. Add network, created and updated timestamps and a version column to orders. Mark existing registry-backed orders as Testnet and distinguish simulated orders. Preserve each existing order ID, registry, owner, buyer, price, answer and status.
3. Add tables as the corresponding phases are implemented. Use unique constraints for wallet identities, listings, transaction events, reviews and worker jobs. Index orders by network, buyer and creation time, and by network, owner and creation time.
4. Deploy reads compatible with existing rows before enforcing new required fields. Confirm row counts and order totals after backfill.

**Pass when** a backup restores, migrations apply once, rerunning the migration runner is safe, and old paid and open orders remain readable.

## 3. Authenticate the wallet

1. Add `backend/app/auth.py` and register its routes in `main.py` using the same local and /api routing pattern as orders. Begin with classic Stellar G accounts, which the current app accepts.
2. Implement `GET /api/auth/challenge` using the Stellar SDK's SEP-10 helpers. Configure a dedicated authentication signer separate from escrow and deployment accounts. Bind the challenge to a configured home domain, web authentication domain, network, wallet and short validity window. Store a one-use challenge record. Publish the appropriate authentication metadata for SEP-10 clients.
3. After connection in `frontend/src/app/wallet.tsx`, explain the sign-in request. Validate the challenge with an established SEP-10 client before requesting a wallet signature. Never submit this sign-in transaction to the ledger. Keep payment signatures separate.
4. Implement `POST /api/auth/verify`. Validate the signed challenge using the SDK, including server signature, account, domain, time bounds, network and signer thresholds. Consume the challenge atomically. Issue a short-lived server session with a Secure, HttpOnly, SameSite cookie. Protect state-changing routes against CSRF. Use HTTPS for deployment.
5. Add session lookup and logout. Invalidate the active session on disconnect, account change or network change. Add a profile with an optional display name and avatar. Treat the verified account as the identity. For contract accounts, plan a separate SEP-45 flow.

**Pass when** an altered, expired, replayed, wrong-network or wrong-wallet challenge fails. A second browser must sign in independently. No private keys are requested.

References include [Stellar SEP-10](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0010.md), [SEP-45](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0045.md) and [OWASP session guidance](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).

## 4. Restore tasks and transaction history across devices

1. In `orders.py`, derive the buyer from the authenticated session. Add paginated `GET /api/orders` and `GET /api/orders/{id}`. Scope every read, file download and mutation to the verified buyer and network. An order ID is public information.
2. Preserve the existing nonce used by the contract. For legacy orders, require proof of ownership before exposing private content. Match funded orders against the on-chain buyer and existing access token during migration where possible. For unverified old uploads require the original order secret to claim them. Never assign a private upload based only on an address typed into a form.
3. Migrate legacy browser secrets through an authenticated claim endpoint. Remove a local secret only after successful migration. Retire old bearer-only access in a planned compatibility window. Keep the anonymous local demo isolated from public orders.
4. Add a transaction table for network, registry, order ID, action, transaction hash, ledger and confirmation status. Verify hashes against the ledger and order details. Reconcile missed submissions from indexed contract events. Show pending, confirmed and failed separately.
5. Replace localStorage-based history in `tasks.tsx` with server pagination. Add status filters, explorer links, refresh and result download. Keep `settlement.ts` checks.

**Pass when** wallet A sees its claimed tasks from another browser, wallet B cannot read them even with an ID, and an interrupted submission is reconciled without a second payment.

## 5. Protect uploads and service capacity before growing traffic

1. Use one public upload limit across UI, proxy and backend. The UI currently advertises 4 MiB while the backend checks 5 MiB. Enforce the smaller public limit before expensive processing. Validate file content, type, encoding, page count, extracted text size and row limits.
2. Store uploads privately with random identifiers and short-lived authorized downloads. Limit parser memory, time and output size. Do not log documents, questions, answers, bearer tokens or credentials. Explain which processors receive text before upload.
3. Replace cleanup triggered by later uploads with a scheduled cleanup job. Define separate expiry rules for uploads, results, filenames and backups. Keep minimal accounting records separately. Offer deletion and document how disputes affect retention.
4. Add per-wallet and IP rate limits alongside the existing shared limits. Bound AI tokens, timeout, retries and cost per order. Check service capacity before requesting funding and provide a refund path during an outage. Prevent funding of expired uploads.
5. Publish privacy, refund and acceptable-use terms. Review the [OWASP file upload guidance](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html).

**Pass when** malformed and oversized files fail before funding, private files cannot be downloaded by other users and an expired file disappears even on an idle day.

## 6. Turn Creator Studio into a working marketplace

1. Add an agents table keyed by network, registry, publisher and listing ID. The existing contract scopes IDs by owner. Two creators may both use ID 2. Add versioned metadata for description, category, supported inputs, execution template, sample output and moderation status.
2. In `backend/app/orders.py`, replace the global PUBLISHER and SERVICES lookup with an indexed catalog. Seed the current publisher's agent 2 as CSV and 3 as PDF. Never infer a new creator's execution type from their numeric ID.
3. Create a server-controlled template registry. Start with approved PDF and CSV handlers. Allow bounded creator parameters, validate schemas and version changes. Keep arbitrary code, unrestricted endpoints and creator-supplied credentials out of the web process.
4. In `creator.tsx`, add a guided form for metadata, price in XLM, template, visibility and a test run. Save drafts to the authenticated creator account. Show a preview before requesting the publish signature.
5. Use `registry.ts` to call publish with the connected owner. Verify the resulting owner, name, ID, active flag and exact integer price against the chain before making the listing discoverable. Add a durable indexer for listings and a resync command. The existing contract does not emit custom listing events, so initially register known IDs and verify each on-chain.
6. Add edit, deactivate and republish operations for owners. Preserve the purchased price, publisher and execution version on each order. Reject stale quotes before funding. Keep historical orders accessible when a listing changes.
7. Update `page.tsx`, `tasks.tsx` and the API to pass publisher plus ID. Replace the hardcoded PDF-versus-CSV conditional with the selected template's input schema. Show publisher, cost, input policy, sample result and refund terms on the agent detail page.

**Pass when** two different Testnet creators publish the same numeric ID, both appear separately, and each purchase executes the correct handler and pays the intended creator.

## 7. Make execution reliable

1. Move long-running model calls out of the HTTP request into a durable job queue with a worker. Enqueue only after verifying the exact funded escrow. Use a unique job key per order and attempt. Claim jobs atomically and store a lease expiry.
2. Record queued, running, completed and failed states separately from payment status. Persist results before announcing delivery. Make retries idempotent and recover abandoned leases. Reject jobs already refunded or settled.
3. Recheck escrow before publishing results. Poll the task endpoint with backoff while a job runs. Stop polling at a terminal state. Display actionable model errors and preserve the current Gemini fallback and bounded retry behavior.
4. For external creator integrations, add a reviewed adapter with restricted outbound destinations, separate credentials, resource limits and a kill switch. Keep this optional until the template marketplace works.

**Pass when** double-clicking Run creates one job, a worker restart recovers work, and retrying a failed model call does not fund escrow again.

## 8. Redesign escrow before real payments

1. Decide and publish who may attest delivery, who resolves disputes, review duration, timeouts, fees, evidence rules and treatment of unavailable parties. A backend delivery signature introduces trust. A result digest alone cannot prove quality or availability.
2. Build a versioned contract alongside the existing registry. Preserve the existing address and settlement flow for old orders. Existing contracts cannot be assumed upgradeable. The current registry has no upgrade method.
3. Add explicit state transitions with role checks and ledger-time deadlines. Store immutable buyer, publisher, asset, amount, order ID, version and fee terms. Keep private content and evidence off-chain.

| Starting state | Authorized action | Result |
|---|---|---|
| Funded | Approved delivery authority confirms available result before deadline | Delivered |
| Funded | Buyer claims after missed delivery deadline | Refunded |
| Delivered | Buyer accepts | Released |
| Delivered | Buyer disputes during review | Disputed |
| Delivered | Eligible caller settles after undisputed review expires | Released |
| Disputed | Authorized resolver decides under published terms | Released or refunded |

4. Provide a bounded fallback when the resolver is unavailable. Enforce one terminal payout. Define exact deadline boundaries. If offering automatic settlement, schedule a service to submit eligible transactions. Elapsed time by itself does not send a transaction.
5. Emit versioned events for funding, delivery, dispute, release and refund. Index by network, contract, transaction and event position. Persist a cursor and reconcile with contract state after interruptions.
6. Add an optional platform fee only after agreeing on terms. Snapshot the fee at funding, define integer rounding and a maximum, and verify gross equals creator proceeds plus fee. Never charge twice on retries.
7. Update the backend, `registry.ts`, `settlement.ts` and task controls together. Keep old and new orders routed by registry version. Show deadlines and signs of finality clearly.
8. Test all actions with valid and invalid authorization, including wrong publisher, unauthorized resolver, duplicate settlement, altered prices, inactive listings, expired deadlines, concurrent refund/release and insufficient funds. Current contract tests use mocked authorization. Add explicit authorization and signed Testnet integration tests.
9. Monitor contract instance, Wasm, listings and unsettled orders. Extend storage lifetimes ahead of expiry and rehearse restoration. See [Stellar storage guidance](https://developers.stellar.org/docs/build/guides/archival/keep-data-alive).

**Pass when** a buyer cannot unilaterally get a refund after recorded delivery outside the dispute policy, failed delivery has a recovery path, and every tested order conserves funds exactly once.

## 9. Build the creator dashboard

1. Add a creator-only API that queries the signed-in publisher's listings, order counts and confirmed settlement events. Exclude buyer files and private questions. Separate pending escrow, released proceeds, refunds and fees using integer stroops.
2. Add a dashboard route with totals, date filters, agent performance, failed jobs, settlement history and CSV export. Define success rate and distinguish execution success from payment success.
3. Reconcile every displayed payout against a verified transfer. A Testnet banner must remain visible for simulated value.

**Pass when** two creators see only their own data and CSV totals match the ledger for a fixed date range.

## 10. Improve the two existing agents

### Document AI

1. Retain the existing summaries and page-cited Q&A. Add an authorized PDF viewer with page navigation. Validate citation page numbers against the actual page count.
2. Add follow-up messages scoped to a single buyer and document. Decide on explicit opt-in retention or require re-upload because successful runs currently clear the original file.
3. Add OCR for scanned pages with cost and time limits. Mark uncertain text. For multiple PDFs, include a document ID in every citation and enforce combined limits.
4. Export answers with sources. Test scanned, encrypted, empty, multilingual and misleading PDFs.

### DataMind AI

1. Extend `csv_agent.py` to return versioned structured statistics alongside the current text. Compute missing values, distributions and trends deterministically.
2. Render accessible charts and tables. Add a cleaning preview with explicit confirmation, preserving the original. Support bounded XLSX parsing with no macro execution.
3. Translate natural-language questions into a limited set of validated operations. Keep user-generated code out of the execution path. Export reports and spreadsheet-safe CSV.

**Pass when** citation links resolve to the correct document and calculated statistics match known fixtures, including missing-value cases.

## 11. Expand the agent catalog

Use one reusable release checklist for every new template.

1. Specify inputs, output schema, maximum cost, timeout, retention and examples. Implement the handler and register its template.
2. Add fixtures, privacy checks and a known-answer evaluation. Show the creator a preview and price estimate.
3. Publish a Testnet listing. Exercise success, failed execution, retry and settlement before enabling discovery.

| Suggested order | Agent | Initial scope |
|---|---|---|
| 1 | Resume AI | Compare a redacted resume to a job description and cite gaps |
| 2 | Code Review AI | Review submitted source text with file and line references, without running it |
| 3 | Research AI | Retrieve permitted public sources and link supporting evidence for claims |
| 4 | Content AI | Generate drafts from a brief with explicit audience and length |
| 5 | Translator AI | Preserve document structure and flag uncertain terms |
| 6 | Presentation AI | Generate an editable slide outline and downloadable deck |

Start with the first three. The other templates are optional.

## 12. Add marketplace discovery and trust

1. Add server-side search, category, file type, price range and availability filters. Sort with stable pagination. Retain the existing instant search for small catalogs.
2. Store favorites per wallet. Compare selected agents by price, input limits, turnaround and verified reviews.
3. Allow one review per eligible completed order with a unique order constraint. Verify buyer ownership server-side. Add moderation, edit history and aggregate ratings.
4. Add creator verification criteria, an approval record and revocation. Label exactly what the badge verifies.
5. Add in-app notifications from order and settlement events with deduplication and read state. Offer opt-in email alerts only after email verification. Exclude private result text.

**Pass when** an unrelated user cannot review a task, retries cannot create duplicate reviews or alerts, and removing an agent preserves old order history.

## 13. Add moderation and support

1. Add report submission for a listing, review or order. Store reason, reporter, target, timestamp and a private evidence reference.
2. Build an admin queue with separate roles for moderation and dispute resolution. Require server-side permission checks and retain an audit trail. Keep signing authority separate from the ordinary admin account.
3. Support hiding listings, suspending new orders, responding to reports, appeals and restoring listings. Preserve refunds and access to paid tasks when new purchases are paused.

**Pass when** moderation can stop new sales without interfering with an existing buyer's settlement rights.

## 14. Make network selection explicit

1. Define an allowlisted configuration per network for passphrase, RPC, Horizon, explorer, registry, publisher and native XLM asset address. Keep Testnet as the development default and fail closed on inconsistent production settings.
2. Use the configuration in `wallet.tsx`, `wallet-check.ts`, `registry.ts`, `tasks.tsx`, `creator.tsx` and `backend/app/orders.py`. Separate Testnet and Mainnet databases, sessions, contract IDs, jobs and indexer cursors.
3. Check the native asset IDs using the CLI commands below. The current Rust contract pins Testnet XLM. Use network-specific approved constants or validated immutable initialization. Never let a buyer select the payment token.
4. Validate the RPC network passphrase at startup and the wallet network before signing when supported. Always pass the intended passphrase explicitly. Show network, amount, recipient and action before requesting a signature.

```sh
stellar contract id asset --asset native --network testnet
stellar contract id asset --asset native --network mainnet
```

**Pass when** mixed network, registry and asset settings prevent payment preparation. Verify in isolated environments without real payments.

## 15. Operate and monitor the service

1. Add structured logs with opaque request IDs, model status codes, latency and job state. Redact secrets and personal content. Alert on repeated failures, queue age, unsettled balances, expiring storage and reconciliation drift.
2. Add database backup schedules and restore exercises, incident response, credential rotation and an emergency pause for new orders. Keep existing settlements possible.
3. Create separate preview and production environments. A custom domain is optional. If added, configure DNS and HTTPS, update authentication domains, cookies and CORS, then verify wallet behavior and historical task recovery before redirecting users.
4. Add browser tests for both themes and System mode, keyboard navigation, phone widths, cancelled signatures, failed funding, wallet changes and pending transactions. Test the Gemini fallback with synthetic data.

**Pass when** a simulated provider outage or deployment rollback preserves existing orders, gives users an actionable status and triggers an alert.

## 16. Release in stages

1. Run all offline checks from step 1. Deploy a separate Testnet candidate and verify each agent with distinct buyer and creator accounts. Test recovery after clearing browser data. Exercise refund, dispute and payout paths. Use synthetic files and budget for any provider charges.
2. Review application and contract security independently, resolve high-impact findings and rerun affected tests. Review terms, privacy obligations and dispute responsibilities for your intended markets with qualified advisers.
3. Record the reviewed source revision, Wasm hash, network, deployment signer and rollback plan. Verify the deployed binary against the reviewed build. See [Stellar contract verification](https://developers.stellar.org/docs/build/guides/conventions/verify-deployed-contract).
4. Only after a separate Mainnet go-ahead, deploy the reviewed Mainnet build with a protected signer, configure the new registry and republish approved listings. Start with a controlled, low-value pilot and reconcile the results before opening public sales. Keep the original Testnet app available for pending orders.

**Release gate** Every active order must have a documented payment or refund path, including during an outage. No Mainnet transaction is needed to implement the preceding development steps.
