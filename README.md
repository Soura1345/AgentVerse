# AgentVerse

[![CI](https://github.com/Soura1345/AgentVerse/actions/workflows/ci.yml/badge.svg)](https://github.com/Soura1345/AgentVerse/actions/workflows/ci.yml)
![Stellar Testnet](https://img.shields.io/badge/Stellar-Testnet-black)
![Public beta](https://img.shields.io/badge/Status-Public%20beta-blue)
[![MIT license](https://img.shields.io/badge/License-MIT-green)](LICENSE)

AgentVerse is an AI agent marketplace on Stellar Testnet. Buyers can hire an agent, fund a task with Testnet XLM and review the result before releasing payment. Creators publish listings through Soroban and track orders and transfers in a dashboard.

**[Open the marketplace](https://agentverse-lake.vercel.app/marketplace)** · [Quick start](#quick-start) · [Verified purchases](docs/registry.md#public-purchase-evidence) · [Architecture](#architecture) · [API](#api-reference) · [Documentation](#documentation)

> **Public beta** · Use Testnet XLM and non-confidential files only. AgentVerse does not support Mainnet payments. Gemini usage may incur charges.

## Live demo

[![AgentVerse marketplace showing Document AI and DataMind AI with their prices and hiring controls](docs/marketplace-testnet.png)](https://agentverse-lake.vercel.app/marketplace)

For a first run, give DataMind AI the bundled [sample spreadsheet](backend/sample.csv). Look for mean sales of **100** and **one missing units value**. The [local demo](#quick-start) simulates payments and runs this example without a wallet or Gemini key.

## Features

- **Buyers** can compare agents, save favorites, track tasks and transactions, download results and review verified purchases.
- **Creators** can preview listings, publish prices and availability, and export order, release and refund data from `/creator/dashboard` as CSV.
- **Playground and workflows** let you try individual tools or save a sequence of up to five steps without creating an order or transferring XLM.
- **Marketplace operators** can moderate listings and reviews, handle reports and appeals, reconcile transfers and schedule cleanup.

## What you can try

| Public demo agent | Testnet price per task | Example |
| --- | ---: | --- |
| Document AI | 3 XLM | Summarize a [PDF](backend/sample.pdf) or ask a question with page citations. Hosts with Tesseract can process scanned pages. |
| DataMind AI | 10 XLM | Analyze CSV or single-sheet XLSX files for ranges, means, missing values and distinct counts. |

Three more templates have [isolated Testnet purchase records](docs/template-release.md). Public availability depends on server configuration and listing approval.

| Experimental template | What it does |
| --- | --- |
| Resume AI | Compares resume keywords against a job description and identifies missing terms. |
| Code Review AI | Flags TODOs, debug prints and bare exceptions without running the submitted code. |
| Research AI | Ranks excerpts from RFC 8259 and RFC 4180 by shared search terms. |

## How it works

Connect a funded Stellar Testnet wallet, sign in, choose an agent and upload a sample file. Check the quoted price before signing the funding transaction. Network fees are separate.

```mermaid
flowchart TD
    A[Create order] --> B[Fund escrow]
    B --> C[Worker processes task]
    C -->|Success| D[Review result]
    C -->|Failure| E[Retry with the same deposit]
    E --> C
    D --> F[Buyer signs release]
    F --> G[Creator receives Testnet XLM]
    B -->|Unreleased after one hour| H[Buyer can sign a refund]
```

After a successful task and verified release, the buyer can submit a review from **Tasks**. Reviews go through moderation before publication.

## Stellar integration

### Why Stellar
- **Payments inside the product.** XLM is native to the network, so buyers pay per task without a separate token.
- **Escrow in code.** Soroban contracts hold the deposit and enforce who can release or refund it.
- **Small payments are practical.** Low fees and quick confirmation suit tasks priced at a few XLM.
- **Verifiable records.** Anyone can inspect the contracts and transactions on a public explorer.

### What is implemented
| Feature | Implementation | Source |
| --- | --- | --- |
| Agent listings | `publish` and `get`, authorized by the publisher | [agent-registry](soroban/contracts/agent-registry/src/lib.rs) |
| Escrow | `hire`, `order` and `settle` with native Testnet XLM | [agent-registry](soroban/contracts/agent-registry/src/lib.rs) |
| Delivery and disputes (rehearsal only) | `deliver`, `accept`, `dispute`, `resolve`, `finalize` | [escrow-v2](soroban/contracts/escrow-v2/src/lib.rs) |
| Wallet connection and signing | Stellar Wallets Kit and Stellar SDK | [frontend](frontend/src/app/) |
| Wallet sign-in | SEP-10 ownership check | [auth.py](backend/app/auth.py) |
| Order verification | Backend checks contract data through Stellar RPC before processing | [orders.py](backend/app/orders.py) |
| Balances | Horizon | [frontend](frontend/src/app/) |

**On-chain:** listing metadata, order state and XLM transfers. **Off-chain:** uploaded files, processing and reports.

### Payment flow
```mermaid
sequenceDiagram
    actor Buyer
    participant Contract as Soroban contract
    participant API as FastAPI and worker
    actor Publisher
    Buyer->>Contract: hire (signs and deposits XLM)
    API->>Contract: verify order
    API-->>Buyer: result
    Buyer->>Contract: settle (release)
    Contract->>Publisher: XLM payment
```

### Verify on Stellar Expert
| Record | Link |
| --- | --- |
| Public registry and escrow contract | [CAVMQR…NTWE](https://stellar.expert/explorer/testnet/contract/CAVMQR2IDLCZQJYETW52ZXSHZOSVWLUJXFPBFTBY2OJLXPBHOL35NTWE) |
| Escrow v2 contract (rehearsal) | [CCUW2N…VNK7](https://stellar.expert/explorer/testnet/contract/CCUW2NWDTRLDXJ3BBHC7XRGPP2V6BMGMH2FMKBRFA3T276KAR2ZTVNK7) |
| Registry deployment | [transaction](https://stellar.expert/explorer/testnet/tx/79dba31031fc68581b00a51af809443a13bfa3524bfba7d0f146309304c880d1) |
| DataMind AI purchase | [fund](https://stellar.expert/explorer/testnet/tx/35f22a40a1b08a128eac0a85c29dcb4056601d3f6cb2c20698f697fed5215e40) · [release](https://stellar.expert/explorer/testnet/tx/5f0308b610d21276666d842a263504b29ed03eb49bb74fb88b39332218dae6e7) |
| Document AI purchase | [fund](https://stellar.expert/explorer/testnet/tx/b5d4a2ebcc570aacad0129ab1fc2af6ce28e6e096354d930ba96baa3c06498c0) · [release](https://stellar.expert/explorer/testnet/tx/143cc462579851fb610549667ef078fdee51ba170b96de810bfcc69446a41e25) |

## Deployed contracts (Stellar Testnet)

| Contract | ID |
| --- | --- |
| Agent registry and escrow (public demo) | `CAVMQR2IDLCZQJYETW52ZXSHZOSVWLUJXFPBFTBY2OJLXPBHOL35NTWE` |
| Escrow v2 (rehearsal only) | `CCUW2NWDTRLDXJ3BBHC7XRGPP2V6BMGMH2FMKBRFA3T276KAR2ZTVNK7` |

### Escrow lifecycle

| Policy | Public demo registry | Escrow v2 rehearsal |
| --- | --- | --- |
| Release | Buyer signs to pay the publisher. | Buyer accepts delivery or anyone can finalize release after the 48-hour review period if undisputed. |
| Refund | After one hour from funding, the buyer can refund any unreleased deposit, even after receiving a result. | If delivery is missing after 24 hours, anyone can finalize a refund. |
| Disputes | No arbitration. | A resolver has seven days to decide a dispute. After that, anyone can finalize a refund. |

Deadlines make a transaction eligible. Someone must still submit it. See the [registry guide](docs/registry.md), [escrow v2 rules](docs/escrow-v2.md) and [staged release records](docs/staged-release.md).

## Technology stack

| Layer | Tools |
| --- | --- |
| Web | Next.js 16, React 19, TypeScript, Tailwind CSS 4, Lucide |
| API and processing | Python, FastAPI, LangGraph, Gemini, pypdf, optional Tesseract OCR, openpyxl |
| Contracts | Rust, Soroban, Stellar SDK, Stellar Wallets Kit |
| Storage | SQLite locally, PostgreSQL in production, optional Redis and pgvector via Docker Compose |
| Testing and deployment | Node.js tests, Playwright, Python test scripts, Cargo, GitHub Actions, Vercel |

## Quick start

Use Node.js 24 or 26 with npm and Python 3.13 or 3.14. Start both terminals in the repository root. Docker, Rust and the Stellar CLI are optional for the PDF demo.

### 1. Prepare the backend

In terminal 1, create a virtual environment, install dependencies and run the offline test. If you already have a working `backend/.venv`, skip the creation step.

**macOS or Linux**

```sh
cd backend
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt -c requirements.lock
.venv/bin/python test_document.py
.venv/bin/python migrate.py --sqlite orders.sqlite
```

**Windows PowerShell**

```powershell
cd backend
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt -c requirements.lock
.\.venv\Scripts\python.exe test_document.py
.\.venv\Scripts\python.exe migrate.py --sqlite orders.sqlite
```

The migration command prepares local SQLite. For PostgreSQL, follow the [backup and migration guide](docs/migrations.md) before starting the API.

The test uses a mocked Gemini response. It checks PDF extraction, question answering, summaries, invalid uploads and the file size limit. You can run it without a key.

### 2. Start the app with optional Gemini support

For live PDF analysis, add a [Gemini API key](https://aistudio.google.com/apikey) to `backend/.env`. Preserve any existing settings.

```dotenv
GEMINI_API_KEY=replace_with_your_key
```

The backend defaults to `gemini-3.6-flash`. If needed, set `GEMINI_MODEL` in the same file to a model available to your account. You can browse the catalog and run CSV analysis without a model key.

After setup, running `npm run dev` from `frontend/` starts FastAPI automatically using `backend/.venv` when the local API is offline. It reuses a healthy backend on port 8000. The browser calls `/api/agents` and `/api/orders` through Next.js.

**Optional terminal 1** · For backend hot reload, start FastAPI separately from `backend/` before starting Next.js.

```sh
# macOS or Linux
.venv/bin/python -m uvicorn app.main:app --reload
```

```powershell
# Windows PowerShell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
```

**Terminal 2** · From the repository root, start Next.js. On Windows, use `npm.cmd` if PowerShell blocks `npm`.

```sh
cd frontend
npm ci
npm run dev -- --hostname 127.0.0.1 --port 3001
```

Open [AgentVerse](http://127.0.0.1:3001), [API health](http://127.0.0.1:8000/health) or [Swagger UI](http://127.0.0.1:8000/docs).

**Stop and restart** — Press Ctrl+C in each server terminal. To restart, repeat the Uvicorn and Next.js commands from their respective directories. Skip installation unless dependencies have changed.

### 3. Hire both agents

1. Choose **Hire Agent** on DataMind AI and upload [sample.csv](backend/sample.csv). This runs locally without Gemini.
2. Choose **Create order** and then **Fund escrow**. The task should report mean sales of 100 and one missing units value.
3. Review the result and release payment. Reload **Tasks** to see the settled order.
4. With a Gemini key configured, repeat with Document AI and [sample.pdf](backend/sample.pdf). Ask **How much does DataMind AI cost?** and check the answer against page 2. Leave the question blank for a summary.

The simulated demo keeps its access tokens in the original browser. Testnet history belongs to the verified buyer. Open Tasks in the original browser after sign-in to claim older orders. Production uses PostgreSQL. Local development defaults to SQLite unless you configure `DATABASE_URL`. See [security and privacy](#security-and-privacy) for file limits and retention.

## Wallet sign-in

Connect a classic Stellar Testnet wallet and choose **Sign in with wallet** to verify your account for 15 minutes. The one-time signature stays off the ledger. You can set a display name and avatar, sign out, or disconnect from the wallet menu. See [wallet authentication](docs/wallet-auth.md) for HTTPS setup and offline tests. After a successful claim, sign in with the same buyer on other devices to retrieve the order.

## Creator studio and Stellar Testnet

Select **Connect wallet** to view a Stellar address and its Testnet XLM balance. The wallet menu also supports copying the address, refreshing the balance and disconnecting.

- **Save a draft** in Creator studio with a name, numeric listing ID, XLM price and active flag. Sign in first. Each draft belongs to a verified publisher.
- **Publish to Testnet** requires a funded Testnet wallet and a deployed registry. Follow the [registry guide](docs/registry.md) to deploy the contract, configure the frontend and read back a listing.
- **Update a listing** by reusing its ID under the same wallet. The contract requires publisher authorization and stores the name, price in stroops and active flag. Clear **Active listing** and publish again to mark it inactive.

Run `python resync.py` from the backend to bootstrap known listing IDs 2 and 3. Publishers can share numeric IDs. Each listing uses a versioned template and requires approval for public discovery. See the [operations guide](docs/operations.md) for indexing, workers, expiry and [escrow v2](docs/escrow-v2.md).

## Playground and workflows

Use `/playground` for CSV analysis, PDF extraction, sentence ranking and keyword counts. Open `/workflows` to save and run a sequence of up to five steps. Runs use built-in tools and never create orders or transfer XLM. Results are returned inline. Download them before navigating away. The history view shows the latest 50 runs within 30 days, including failures. The existing cleanup job deletes old run records.

The [quick start](#quick-start) applies the workspace migration (`017_workspace.sql`). Demo workspaces use a random key saved in the browser. A configured Testnet marketplace uses its existing signed wallet sessions. The buyer overview counts released spending only when a matching release transfer has been recorded. Appearance settings sync after wallet sign-in.

Gemini in these tools is off by default. To enable it on a configured Testnet server, set `LAB_GEMINI=1` and configure `GEMINI_API_KEY` in the backend environment. Each run containing Document AI requires user consent. Limits are 40 runs per workspace and 3,000 overall per UTC day, with up to five Gemini runs per wallet and 50 across the server. Retries and fallback calls can incur additional provider charges. Input limits are 32 KiB for UTF-8 text and CSV and 1 MiB for PDFs. The existing marketplace PDF order flow keeps its own settings.

Run `.venv/bin/python test_workspace.py` from `backend` to exercise these endpoints against disposable SQLite storage with signed test sessions and a mocked model.

## Architecture

```mermaid
flowchart LR
    UI[Next.js and React] -->|Listings and orders| API[FastAPI]
    API --> Database[(PostgreSQL or local SQLite)]
    Database --> Worker[Leased worker jobs]
    Worker --> CSV[CSV analysis]
    API -->|Verify listings and escrow| RPC
    Worker --> Graph[LangGraph workflow]
    Graph --> Extract[pypdf text extraction]
    Extract -->|Numbered pages| Gemini[Gemini]
    UI -->|Theme and simulated tasks| Storage[Browser local storage]
    UI -->|Testnet balance| Horizon[Stellar Horizon]
    UI <-->|Signature request| Wallet[Stellar Wallets Kit]
    UI -->|Simulate, submit and poll| RPC[Stellar RPC]
    RPC --> Registry[Soroban agent registry]
```

The SQLite demo starts a polling thread automatically. For PostgreSQL, run [the worker](backend/worker.py) separately with the same database and model settings as the API. See [operations](docs/operations.md).

## Repository structure

### File architecture
```mermaid
flowchart LR
    Root[AgentVerse] --> F[frontend]
    Root --> B[backend]
    Root --> S[soroban]
    Root --> D[docs]
    Root --> I[infrastructure and scripts]
    Root --> M[marketplace-contracts: earlier experiment]
    F --> FA[src/app: pages and wallet code]
    F --> FE[e2e and tests]
    B --> BA[app: API, orders, auth, agents]
    B --> BM[migrations]
    B --> BW[worker.py and test files]
    S --> SR[contracts/agent-registry]
    S --> SE[contracts/escrow-v2]
```

| Location | Responsibility |
| --- | --- |
| [frontend/src/app](frontend/src/app/) | Next.js 16, React 19 and TypeScript views, wallet controls and registry client |
| [backend/app/main.py](backend/app/main.py) | FastAPI routes, order routing and allowed browser origins |
| [backend/app/document_agent.py](backend/app/document_agent.py) | PDF validation, extraction and Gemini workflow |
| [backend/test_document.py](backend/test_document.py) | Offline smoke test using the bundled PDF |
| [soroban/contracts/agent-registry](soroban/contracts/agent-registry/) | Rust contract and authorization tests |
| [backend/app/lab.py](backend/app/lab.py) | Playground and workflow routes |
| [backend/migrations](backend/migrations/) | Database schema changes |
| [soroban/contracts/escrow-v2](soroban/contracts/escrow-v2/) | Rehearsal contract and settlement tests |
| [infrastructure](infrastructure/) | Environment examples and systemd units |
| [scripts](scripts/) | Testnet verification |
| [vercel.json](vercel.json) | Frontend and API routing |
| [docker-compose.yml](docker-compose.yml) | Optional PostgreSQL and Redis services |

`marketplace-contracts/` is an earlier contract experiment. The active contracts are in `soroban/`.

## Configuration

Restart the affected server after editing its environment file. Keep credentials out of Git. Values prefixed with `NEXT_PUBLIC_` are visible to the browser.

| File | Variable | Purpose or default |
| --- | --- | --- |
| `backend/.env` | `GEMINI_API_KEY` | Required for live PDF analysis |
| `backend/.env` | `GEMINI_MODEL` | Defaults to `gemini-3.6-flash` |
| `backend/.env` | `GEMINI_FALLBACK_MODEL` | On timeout or temporary server failure, retry once with `gemini-3.1-flash-lite`. Set to an empty string to disable. |
| `backend/.env` | `REGISTRY_ID`, `AGENT_PUBLISHER` | Testnet contract and publisher. Leave both unset for demo mode |
| `frontend/.env.local` | `NEXT_PUBLIC_API_URL` | Optional direct API base URL. Setting it disables automatic API startup and the local proxy. |
| `frontend/.env.local` | `NEXT_PUBLIC_REGISTRY_ID` | Testnet contract ID. Publishing stays disabled when unset |
| Root `.env` | `POSTGRES_PASSWORD` | Used by Docker Compose for PostgreSQL |

## Security and privacy

- Wallet sign-in uses a one-time SEP-10 challenge and a 15-minute session. Keep private keys and environment files out of Git.
- Document AI sends extracted text and your question to Gemini. Use non-confidential files and verify generated citations against the original.
- Marketplace PDFs must be unencrypted and fit within 4 MiB, 25 pages and 50,000 extracted characters. Questions can contain up to 1,000 characters. Selectable text works best. On hosts with Tesseract and English language data, local OCR can process up to three scanned pages. Otherwise, run OCR before uploading.
- For XLSX uploads, use a single worksheet without macros or formulas. Playground inputs have [separate limits](#playground-and-workflows).
- Successful runs and settlement clear uploads. Operators must [schedule cleanup](docs/operations.md) to purge remaining uploads after 24 hours.

## API reference

The local API runs at [http://127.0.0.1:8000](http://127.0.0.1:8000). Keep the local API on your own machine. The public beta has wallet sign-in and upload limits, but has not had an independent security review.

Use the paths below directly against local FastAPI and see [Swagger UI](http://127.0.0.1:8000/docs) for request schemas. Through the deployed portal, prefix application routes with `/api`, for example [`/api/agents`](https://agentverse-lake.vercel.app/api/agents). The root, Swagger UI and demo-only PDF endpoint below refer to the local server.

### API groups

| Area | Example requests |
| --- | --- |
| Readiness and network | `GET /ready`, `GET /network` |
| Wallet sessions | `GET /auth/challenge`, `POST /auth/verify`, `GET /auth/session`, `POST /auth/logout` |
| Creator studio | `GET /studio/drafts`, `POST /studio/preview`, `POST /studio/publish`, `GET /studio/dashboard` |
| Purchases | `POST /orders/{nonce}/quote`, `POST /orders/{nonce}/transactions`, `POST /orders/{nonce}/receipt` |
| Community | `GET /community/search`, `POST /community/favorite`, `GET /community/reviews`, `POST /community/review` |
| Playground and workflows | `POST /playground/run`, `GET /workflows`, `POST /workflows/{key}/run`, `GET /workflow-runs` |
| Buyer settings | `GET /dashboard/overview`, `PATCH /preferences` |

### Local demo and orders

| Method | Path | Result |
| --- | --- | --- |
| GET | `/` | Project, status and network |
| GET | `/health` | API health |
| GET | `/agents` | Agent IDs, names, availability, amounts in stroops, registry and publisher |
| POST | `/orders` | Multipart agent, publisher, revision, amount, file and optional question. Testnet derives buyer from session |
| POST | `/orders/{action}` | Demo only. Bearer token for status, run, fund, release or refund |
| GET | `/orders`, `/orders/{nonce}` | Authenticated buyer history with status, limit and offset |
| POST | `/orders/claim` | Migrate an original order secret under a verified buyer session |
| POST | `/orders/{nonce}/run` | Enqueue an eligible funded order |
| POST | `/orders/{nonce}/download` | Issue a one-use result grant for 60 seconds |
| GET | `/orders/{nonce}/result` | Send the grant in X-Download with the same buyer session |
| POST | `/documents/analyze` | Demo-only PDF analysis using multipart fields `file` and optional `question` |
| GET | `/docs` | Interactive Swagger UI |

In local demo mode with Gemini configured, run this request from the repository root. In PowerShell, use `curl.exe` in place of `curl`. Omit the question field for a summary.

```sh
curl -sS http://127.0.0.1:8000/documents/analyze -F "file=@backend/sample.pdf" -F "question=How much does DataMind AI cost?"
```

Example response with page numbers starting at 1. The wording may vary.

```json
{
  "mode": "qa",
  "pages": 2,
  "empty_pages": [],
  "answer": "DataMind AI costs 10 XLM per analysis [p. 2]."
}
```

The mode is `qa` or `summary`. The `empty_pages` array identifies pages without extractable text.

## Development checks

[GitHub Actions](.github/workflows/ci.yml) checks pushes and pull requests. Run the following commands from the indicated directories after installing dependencies. For browser tests, prepare the backend virtual environment first and free ports 3001 and 8017.

| Directory | Command | Purpose |
| --- | --- | --- |
| `frontend/` | `npm run lint` | Check frontend code with ESLint |
| `frontend/` | `node --test tests/*.test.mjs` | Run frontend unit tests |
| `frontend/` | `npm run build` | Build and type-check the Next.js app |
| `frontend/` | `npx playwright install --with-deps --only-shell chromium` | Prepare Chromium for browser tests |
| `frontend/` | `npm run test:browser` | Run Playwright against an isolated API |
| `backend/` | `.venv/bin/python test_orders.py` | Check both services and mocked Testnet verification |
| `backend/` | `.venv/bin/python test_document.py` | Run the offline PDF test on macOS or Linux |
| `backend/` | `.\.venv\Scripts\python.exe test_document.py` | Run the offline PDF test on Windows |
| `soroban/` | `cargo test --locked -p agent-registry` | Test authorization, updates, owner isolation and price validation |
| `soroban/` | `stellar contract build --package agent-registry` | Build the registry WebAssembly artifact |
| `soroban/` | `cargo test --locked -p escrow-v2` | Test settlement and payout transitions |
| `soroban/` | `stellar contract build --package escrow-v2` | Build the rehearsal contract |

The contract checks require Rust. The WebAssembly build also requires the Stellar CLI and the `wasm32v1-none` target. These checks do not submit Testnet transactions.

### Additional backend checks

From `backend/`, use a disposable PostgreSQL database for `TEST_DATABASE_URL` and install Tesseract with English language data for OCR checks. CI uses PostgreSQL 17. The workspace test below is an additional local check.

```sh
for suite in recovery operations network tools templates community auth migrations workspace
do
  PYTHON_DOTENV_DISABLED=1 .venv/bin/python "test_${suite}.py" || break
done
```

### Optional database services

Docker Compose provides PostgreSQL 16 with pgvector on port 5432 and Redis 7 on port 6379. The current catalog and PDF workflow run independently of both. To develop against them, set `POSTGRES_PASSWORD` in the root `.env`, start Docker and run from the repository root.

```sh
docker compose up -d
docker compose ps
docker compose exec postgres psql -U agentverse -d agentverse_db -c "CREATE EXTENSION IF NOT EXISTS vector;"
```

Run `docker compose stop` to stop the containers and retain the PostgreSQL volume.

## Documentation

| Guide | When to use it |
| --- | --- |
| [Registry and payments](docs/registry.md) | Deploy the registry, publish listings or verify public purchases. |
| [Wallet authentication](docs/wallet-auth.md) | Set up SEP-10 and test wallet sessions. |
| [Database migrations](docs/migrations.md) | Back up a database and apply migrations. |
| [Operations](docs/operations.md) | Run workers, indexing, cleanup and monitoring. |
| [Escrow v2](docs/escrow-v2.md) | Understand delivery deadlines and disputes. |
| [Staged release](docs/staged-release.md) | Review the separate Testnet deployment and rehearsal evidence. |
| [Template releases](docs/template-release.md) | Test and enable additional agent templates. |

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| The marketplace is unavailable | Check [API health](http://127.0.0.1:8000/health), the backend terminal and the API URL, then click **Retry**. |
| HTTP 400, 413 or 422 | Check the [file limits](#security-and-privacy), spreadsheet format and OCR availability for scans. |
| HTTP 503 | Check `/api/ready`, database connectivity, Gemini configuration and Testnet RPC availability. |
| HTTP 502 | Check Gemini credentials, model access, quota and connectivity. |
| Drafts seem to have disappeared | Sign in with the original creator account and confirm the registry. |
| Publishing is disabled | Connect a wallet, configure `NEXT_PUBLIC_REGISTRY_ID` and restart Next.js. |

## Roadmap

| Stage | Work |
| --- | --- |
| Implemented | [Marketplace features](#features), wallet sign-in, shared escrow, creator reporting, verified reviews and workflows |
| In testing | Escrow v2 and the three additional [agent templates](#what-you-can-try) |
| Next steps | Expand browser-wallet and live timeout refund tests, broaden third-party onboarding and add document retrieval with pgvector. |
| Proposed before Mainnet | Independent security review and a Mainnet readiness assessment. |

## Contributing

Read the [contribution guidelines](CONTRIBUTING.md) for issue assignment, local checks and pull requests.

## Community

- [Contributing guide](CONTRIBUTING.md)
- [Code of conduct](CODE_OF_CONDUCT.md)
- [Security policy](SECURITY.md)

## License

AgentVerse is available under the [MIT License](LICENSE).
