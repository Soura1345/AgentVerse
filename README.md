# AgentVerse

AgentVerse is an AI marketplace prototype on Stellar Testnet. **Document AI** summarizes PDFs and answers questions with page references. **Creator studio** lets developers draft agent listings and publish their metadata to a configured Soroban contract.

[Public Testnet marketplace](https://agentverse-lake.vercel.app/) · [Verified purchases](docs/registry.md#public-purchase-evidence) · [Quick start](#quick-start) · [Architecture](#architecture) · [API](#api-reference) · [Testnet publishing](docs/registry.md) · [Development checks](#development-checks)

## What you can try

| Agent | Demo price | Service |
| --- | ---: | --- |
| Document AI | 3 XLM | PDF summaries and questions with page citations |
| DataMind AI | 10 XLM | CSV ranges, means, missing values and distinct counts |

Both agents use the same order and task dashboard. The unconfigured local demo simulates payments without a wallet. Follow the [registry guide](docs/registry.md) for wallet-signed Testnet escrow. Gemini usage may incur charges.

## Playground and workflows

Use `/playground` for CSV analysis, PDF extraction, sentence ranking and keyword counts. Open `/workflows` to save and run a sequence of up to five steps. Runs use built-in tools and never create orders or transfer XLM. Results are returned inline. Download them before navigating away. The history view shows the latest 50 runs within 30 days, including failures. The existing cleanup job deletes old run records.

Apply migrations through `017_workspace.sql` before starting the updated backend. Demo workspaces use a random key saved in the browser. A configured Testnet marketplace uses its existing signed wallet sessions. The buyer overview counts released spending only when a matching release transfer has been recorded. Appearance settings sync after wallet sign-in.

Gemini in these tools is off by default. To enable it on a configured Testnet server, set `LAB_GEMINI=1` and configure `GEMINI_API_KEY` in the backend environment. Each run containing Document AI requires user consent. Limits are 40 runs per workspace and 3,000 overall per UTC day, with up to five Gemini runs per wallet and 50 across the server. Retries and fallback calls can incur additional provider charges. Input limits are 32 KiB for UTF-8 text and CSV and 1 MiB for PDFs. The existing marketplace PDF order flow keeps its own settings.

Run `.venv/bin/python test_workspace.py` from `backend` to exercise the new endpoints against disposable SQLite storage with signed test sessions and a mocked model.

## Quick start

Use Node.js 24 or 26 with npm and Python 3.13 or 3.14. Start both terminals in the repository root. Docker, Rust and the Stellar CLI are optional for the PDF demo.

### 1. Prepare the backend

In terminal 1, create a virtual environment, install dependencies and run the offline test. If you already have a working `backend/.venv`, skip the creation step.

**macOS or Linux**

```sh
cd backend
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python test_document.py
.venv/bin/python migrate.py --sqlite orders.sqlite
```

**Windows PowerShell**

```powershell
cd backend
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe test_document.py
.\.venv\Scripts\python.exe migrate.py --sqlite orders.sqlite
```

The migration command prepares local SQLite. For PostgreSQL, follow the [backup and migration guide](docs/migrations.md) before starting the API.

The test uses a mocked Gemini response. It checks PDF extraction, question answering, summaries, invalid uploads and the file size limit. You can run it without a key.

### 2. Configure Gemini and start both servers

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
4. Repeat with Document AI and [sample.pdf](backend/sample.pdf). Ask **How much does DataMind AI cost?** and check the answer against page 2. Leave the question blank for a summary.

The simulated demo keeps its access tokens in the original browser. Testnet history belongs to the verified buyer. Open Tasks in the original browser after sign-in to claim older orders. Production uses PostgreSQL. Local development defaults to SQLite unless you configure `DATABASE_URL`. Successful runs and settlement clear uploads. Run the scheduled cleanup service to purge uploads after 24 hours. See [operations](docs/operations.md).

> **Privacy and limits** — Use non-confidential PDFs. FastAPI sends extracted text and your question to Gemini. Choose an unencrypted PDF with selectable text, up to 4 MiB in the browser, 25 pages and 50,000 extracted characters. Questions can contain up to 1,000 characters. Image-only scans require OCR before upload. Verify generated citations against the original document.

## Wallet sign-in

Connect a classic Stellar Testnet wallet and choose **Sign in with wallet** to verify your account for 15 minutes. The one-time signature stays off the ledger. You can set a display name and avatar, sign out, or disconnect from the wallet menu. See [wallet authentication](docs/wallet-auth.md) for HTTPS setup and offline tests. After a successful claim, sign in with the same buyer on other devices to retrieve the order.

## Creator studio and Stellar Testnet

Select **Connect wallet** to view a Stellar address and its Testnet XLM balance. The wallet menu also supports copying the address, refreshing the balance and disconnecting.

- **Save a draft** in Creator studio with a name, numeric listing ID, XLM price and active flag. Sign in first. Each draft belongs to a verified publisher.
- **Publish to Testnet** requires a funded Testnet wallet and a deployed registry. Follow the [registry guide](docs/registry.md) to deploy the contract, configure the frontend and read back a listing.
- **Update a listing** by reusing its ID under the same wallet. The contract requires publisher authorization and stores the name, price in stroops and active flag. Clear **Active listing** and publish again to mark it inactive.

Run `python resync.py` from the backend to bootstrap known listing IDs 2 and 3. Publishers can share numeric IDs. Each approved listing uses a versioned CSV or PDF template. See the [operations guide](docs/operations.md) for indexing, workers, expiry and [escrow v2](docs/escrow-v2.md).

## Deployed contracts (Stellar Testnet)

| Contract | ID |
| --- | --- |
| Agent registry and escrow (public demo) | `CAVMQR2IDLCZQJYETW52ZXSHZOSVWLUJXFPBFTBY2OJLXPBHOL35NTWE` |
| Escrow v2 (rehearsal only) | `CCUW2NWDTRLDXJ3BBHC7XRGPP2V6BMGMH2FMKBRFA3T276KAR2ZTVNK7` |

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

| Location | Responsibility |
| --- | --- |
| [frontend/src/app](frontend/src/app/) | Next.js 16, React 19 and TypeScript views, wallet controls and registry client |
| [backend/app/main.py](backend/app/main.py) | FastAPI routes, order routing and allowed browser origins |
| [backend/app/document_agent.py](backend/app/document_agent.py) | PDF validation, extraction and Gemini workflow |
| [backend/test_document.py](backend/test_document.py) | Offline smoke test using the bundled PDF |
| [soroban/contracts/agent-registry](soroban/contracts/agent-registry/) | Rust contract and authorization tests |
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

## API reference

The local API runs at [http://127.0.0.1:8000](http://127.0.0.1:8000). Keep the local API on your own machine. The public beta has wallet sign-in and upload limits, but has not had an independent security review.

| Method | Path | Result |
| --- | --- | --- |
| GET | `/` | Project, status and network |
| GET | `/health` | API health |
| GET | `/agents` | Agent IDs, names, availability, amounts in stroops, registry and publisher |
| POST | `/orders` | Multipart agent, publisher, revision, amount, file and optional question. Testnet derives buyer from session |
| POST | `/orders/{action}` | Demo only. Bearer token for status, run, fund, release or refund |
| GET | `/orders`, `/orders/{id}` | Authenticated buyer history with status, limit and offset |
| POST | `/orders/claim` | Migrate an original order secret under a verified buyer session |
| POST | `/orders/{id}/run` | Enqueue an eligible funded order |
| POST | `/orders/{id}/download` | Issue a one-use result grant for 60 seconds |
| GET | `/orders/{id}/result` | Send the grant in X-Download with the same buyer session |
| POST | `/documents/analyze` | Demo-only PDF analysis using multipart fields `file` and optional `question` |
| GET | `/docs` | Interactive Swagger UI |

In demo mode, run this request from the repository root. In PowerShell, use `curl.exe` in place of `curl`. Omit the question field for a summary.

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

Run each group from the indicated directory after installing dependencies.

| Directory | Command | Purpose |
| --- | --- | --- |
| `frontend/` | `npm run lint` | Check frontend code with ESLint |
| `frontend/` | `npm run build` | Build and type-check the Next.js app |
| `backend/` | `.venv/bin/python test_orders.py` | Check both services and mocked Testnet verification |
| `backend/` | `.venv/bin/python test_document.py` | Run the offline PDF test on macOS or Linux |
| `backend/` | `.\.venv\Scripts\python.exe test_document.py` | Run the offline PDF test on Windows |
| `soroban/` | `cargo test -p agent-registry` | Test authorization, updates, owner isolation and price validation |
| `soroban/` | `stellar contract build --package agent-registry` | Build the registry WebAssembly artifact |

The contract checks require Rust. The WebAssembly build also requires the Stellar CLI and the `wasm32v1-none` target. These checks do not submit Testnet transactions.

### Optional database services

Docker Compose provides PostgreSQL 16 with pgvector on port 5432 and Redis 7 on port 6379. The current catalog and PDF workflow run independently of both. To develop against them, set `POSTGRES_PASSWORD` in the root `.env`, start Docker and run from the repository root.

```sh
docker compose up -d
docker compose ps
docker compose exec postgres psql -U agentverse -d agentverse_db -c "CREATE EXTENSION IF NOT EXISTS vector;"
```

Run `docker compose stop` to stop the containers and retain the PostgreSQL volume.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| The marketplace is unavailable | Check [API health](http://127.0.0.1:8000/health), the backend terminal and the API URL, then click **Retry**. |
| HTTP 400, 413 or 422 | Check that the upload is a readable, unencrypted PDF with selectable text and meets the size, page and character limits. |
| HTTP 503 | Check `/api/ready`, database connectivity, Gemini configuration and Testnet RPC availability. |
| HTTP 502 | Check Gemini credentials, model access, quota and connectivity. |
| Drafts seem to have disappeared | Sign in with the original creator account and confirm the registry. |
| Publishing is disabled | Connect a wallet, configure `NEXT_PUBLIC_REGISTRY_ID` and restart Next.js. |

## Roadmap

- Verify signed orders in browser wallet extensions and live timeout refunds.
- Support approved third-party agents and developer earnings.
- Add document retrieval with PostgreSQL and pgvector.
- Add verified reviews for completed tasks.
