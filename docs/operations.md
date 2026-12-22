# Marketplace operations

Run migrations before starting any service. Back up and restore into a disposable database first.
Keep the original registry in REGISTRY_ID and AGENT_PUBLISHER set to its bootstrap publisher.
Bearer-only Testnet access ended with migration 005. The authenticated claim route remains
available for old profiles. During a staged migration set LEGACY_STATUS_UNTIL to a
specific Unix cutoff, for example 30 days after rollout. Until then the old
status URL accepts a secret only with a matching session, HTTPS Origin and
CSRF token. The default disables that route. No public order is readable by
bearer alone. Older receipts outside RPC retention stay local for manual review. Preserve the original browser origin until claims complete.
Simulated orders use separate local bearer storage.

Install the units in infrastructure/systemd on a Linux host with the application in
/opt/agentverse, a dedicated agentverse user and private /etc/agentverse/backend.env.
Enable agentverse-cleanup.timer with systemctl enable --now. On managed infrastructure
schedule backend/cleanup.py every five minutes with the same private database.
Monitor exit codes and alert on missed runs. Grant only the necessary table permissions.
Use TLS and encrypted database and backup storage. Rotate backups within 30 days and
run cleanup immediately after restoring. Never log request bodies, cookies or provider inputs.
Configure the trusted proxy to set the real peer IP. Reject oversized requests at ingress.

## Catalog

Run python resync.py from backend after migrations to seed known listings and
periodically to recheck active publications. The authenticated publisher creates a
draft, previews it, signs publish and requests indexing. Review exact metadata
and version in agent_versions and run python resync.py --approve PUBLISHER ID REVISION.
APPROVED_CREATORS can list comma-separated trusted Testnet publishers for automatic
approval. Other publishers remain pending. Deactivate by clearing Active and publishing.
Additional text templates require the release checks below. Unlisted metadata
does not hide public on-chain fields.

## Workers

Run backend/worker.py under a supervisor alongside the API with the same database,
registry and model configuration. Enable agentverse-worker.service on the worker
host. SQLite demos run a polling thread automatically. The worker also checks expiry every five minutes while idle. Jobs are leased for five
minutes with at most three claims per attempt. A retry creates another attempt
on the same funded order. Monitor queue age, expired leases and model budgets.
Only approved built-in handlers execute. External adapters are disabled.

Upload review follows the [OWASP file upload guidance](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html).
The file cap is 4 MiB with 64 KiB of additional request framing. Linux production
parsers have a 384 MiB address-space limit and a 12-second wall clock timeout.
Use Linux for the parser service, restrict network egress and run as a low-privilege
user. The macOS development parser watches resident memory. Windows has only the
subprocess timeout. File processing does not provide antivirus scanning.

## Creator reports and agent tools

Apply migrations through 014 before starting the API, worker or indexer. Install
backend/requirements.txt constrained by requirements.lock. Install Tesseract 5
and English language data on preview, API and worker hosts. Rendered page images
are returned only after matching the signed buyer and re-upload digest. OCR
is local, capped at three scanned pages across three documents and three seconds
per scan. The combined limits remain 25 pages, 50,000 characters and 4 MiB.
A follow-up sends only the selected document and a fresh question to Gemini.
No follow-up transcript is persisted. Older orders without fingerprints retain
their original result and cannot use the viewer. For spreadsheets use one
formula-free worksheet. Cleaning downloads a separate CSV with trimmed cells
and escaped formula prefixes. Trend is the final minus initial nonempty number.

Open /creator/dashboard from the signed-in studio. Monetary totals are exact
decimal stroop strings. Order performance uses the order creation date, failed
attempts use queue timestamps and transfers use inclusive UTC ledger dates.
Pending means still-open verified deposits made within those dates. No platform
fees apply. The payout and refund history requires a successful matched invocation
and native token event with the expected parties and amount. Historical orders
without stored transfer evidence remain readable but do not add income.
Replay the event index or re-import a matching receipt while RPC history permits.
See [template release checks](template-release.md) for approved handler setup.

## Trust and support

Open Advanced search in the marketplace to compare agents and manage alerts,
favorites, reports and the staff queue. Use separate comma-separated public
wallet allowlists in MODERATOR_ACCOUNTS and DISPUTE_ACCOUNTS. Put every
operational signing address in SIGNING_ACCOUNTS to exclude it from both.
No staff permissions are granted by default. Never place escrow signing keys
on the admin or API host. Moderators review public samples for accuracy and
privacy, confirm a signed active publication and record their reason before
issuing the publisher badge. It verifies control and sample review only.
Approval of an edited review is revision-specific. Only ready orders with
verified publisher transfers qualify. Reports use opaque private case references,
never a URL fetched by the service. Appeals are available after a response.
Restrict database access to review history, staff notes and reports.

Pausing stops marketplace quotes and funding submissions. Hiding also removes
the listing from discovery. These controls survive republication. They do not
disable independent direct calls to an existing public contract, reverse a
signed transaction or change paid order access. Dispute staff handle order
reports only. A separate resolver must still sign on-chain decisions before
the escrow deadline.

For opt-in email set SMTP_HOST, SMTP_FROM, SMTP_USER and SMTP_PASSWORD for
implicit TLS on port 465 and schedule backend/send_alerts.py once a minute.
No email is enabled until the buyer verifies the ten-minute code. Dispatch
claims each event before sending to prevent duplicate mail. Monitor failures
because a delivery failure requires operator review. In-app events remain
available independently. No task inputs or answers appear in alerts.
