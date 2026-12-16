# AgentVerse

AgentVerse is an AI marketplace prototype on Stellar Testnet. **Document AI** summarizes PDFs and answers questions with page references. **Creator studio** lets developers draft agent listings and publish their metadata to a configured Soroban contract.

[Quick start](#quick-start) · [Architecture](#architecture) · [API](#api-reference) · [Testnet publishing](docs/registry.md) · [Development checks](#development-checks)

![AgentVerse marketplace showing Document AI and two preview agents](docs/marketplace.png)

## What you can try

| Agent | Sample price | Availability |
| --- | ---: | --- |
| Document AI | 3 XLM | Upload a PDF in **My workspace** for a summary or an answer |
| Research AI | 5 XLM | Preview |
| DataMind AI | 10 XLM | Preview |

The marketplace supports search and remembers your light or dark theme. Prices are illustrative. **Document AI requires no wallet and charges no XLM.** Gemini usage may count against your provider quota or incur charges.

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
```

**Windows PowerShell**

```powershell
cd backend
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe test_document.py
```

The test uses a mocked Gemini response. It checks PDF extraction, question answering, summaries, invalid uploads and the file size limit. You can run it without a key.

### 2. Configure Gemini and start both servers

For live PDF analysis, add a [Gemini API key](https://aistudio.google.com/apikey) to `backend/.env`. Preserve any existing settings.

```dotenv
GEMINI_API_KEY=replace_with_your_key
```

The backend defaults to `gemini-3.6-flash`. If needed, set `GEMINI_MODEL` in the same file to a model available to your account. You can browse the catalog and save local drafts without a key.

**Terminal 1** · From `backend/`, start FastAPI.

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

### 3. Try the sample PDF

1. Select **Try Document AI** and choose [backend/sample.pdf](backend/sample.pdf).
2. Ask **How much does DataMind AI cost?** and select **Analyze PDF**.
3. Check the answer against page 2, which lists **10 XLM per analysis**.
4. Upload the file again with the question blank to request a summary.

Each request is independent. Results remain in the current tab until you select **Clear all**, reload or close the tab.

> **Privacy and limits** — Use non-confidential PDFs. FastAPI sends extracted text and your question to Gemini. Choose an unencrypted PDF with selectable text, up to 5 MiB, 25 pages and 50,000 extracted characters. Questions can contain up to 1,000 characters. Image-only scans require OCR before upload. Verify generated citations against the original document.

## Creator studio and Stellar Testnet

Select **Connect wallet** to view a Stellar address and its Testnet XLM balance. The wallet menu also supports copying the address, refreshing the balance and disconnecting.

- **Save a draft** in Creator studio with a name, numeric listing ID, XLM price and active flag. Guest drafts and each wallet’s drafts are stored separately in the current browser profile. Connect first if you plan to publish.
- **Publish to Testnet** requires a funded Testnet wallet and a deployed registry. Follow the [registry guide](docs/registry.md) to deploy the contract, configure the frontend and read back a listing.
- **Update a listing** by reusing its ID under the same wallet. The contract requires publisher authorization and stores the name, price in stroops and active flag. Clear **Active listing** and publish again to mark it inactive.

The public catalog still shows the three sample agents. Publishing records metadata only. Automatic discovery, agent hosting, escrow and payments are outside the current implementation.

## Architecture

```mermaid
flowchart LR
    UI[Next.js and React] -->|Sample prices| API[FastAPI]
    UI -->|PDF and optional question| API
    API --> Graph[LangGraph workflow]
    Graph --> Extract[pypdf text extraction]
    Extract -->|Numbered pages| Gemini[Gemini]
    UI -->|Theme and drafts| Storage[Browser local storage]
    UI -->|Testnet balance| Horizon[Stellar Horizon]
    UI <-->|Signature request| Wallet[Stellar Wallets Kit]
    UI -->|Simulate, submit and poll| RPC[Stellar RPC]
    RPC --> Registry[Soroban agent registry]
```

| Location | Responsibility |
| --- | --- |
| [frontend/src/app](frontend/src/app/) | Next.js 16, React 19 and TypeScript views, wallet controls and registry client |
| [backend/app/main.py](backend/app/main.py) | FastAPI routes, sample catalog and allowed browser origins |
| [backend/app/document_agent.py](backend/app/document_agent.py) | PDF validation, extraction and Gemini workflow |
| [backend/test_document.py](backend/test_document.py) | Offline smoke test using the bundled PDF |
| [soroban/contracts/agent-registry](soroban/contracts/agent-registry/) | Rust contract and authorization tests |
| [ai-engine](ai-engine/) | Placeholders for future agents and workflows |
| [docker-compose.yml](docker-compose.yml) | Optional PostgreSQL and Redis services |

## Configuration

Restart the affected server after editing its environment file. Keep credentials out of Git. Values prefixed with `NEXT_PUBLIC_` are visible to the browser.

| File | Variable | Purpose or default |
| --- | --- | --- |
| `backend/.env` | `GEMINI_API_KEY` | Required for live PDF analysis |
| `backend/.env` | `GEMINI_MODEL` | Defaults to `gemini-3.6-flash` |
| `frontend/.env.local` | `NEXT_PUBLIC_API_URL` | Defaults to `http://127.0.0.1:8000` without a trailing slash |
| `frontend/.env.local` | `NEXT_PUBLIC_REGISTRY_ID` | Testnet contract ID. Publishing stays disabled when unset |
| Root `.env` | `POSTGRES_PASSWORD` | Used by Docker Compose for PostgreSQL |

## API reference

The local API runs at [http://127.0.0.1:8000](http://127.0.0.1:8000). Keep it local while authentication and rate limiting are pending.

| Method | Path | Result |
| --- | --- | --- |
| GET | `/` | Project, status and network |
| GET | `/health` | API health |
| GET | `/agents` | Sample agent IDs, names, prices, currencies and categories |
| POST | `/documents/analyze` | PDF analysis using multipart fields `file` and optional `question` |
| GET | `/docs` | Interactive Swagger UI |

Run this request from the repository root. In PowerShell, use `curl.exe` in place of `curl`. Omit the question field for a summary.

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
| The catalog appears but PDF analysis cannot connect | The frontend includes fallback sample prices. Check [API health](http://127.0.0.1:8000/health), the API URL and the frontend origin. FastAPI allows local HTTP origins on ports 3000 and 3001. |
| HTTP 400, 413 or 422 | Check that the upload is a readable, unencrypted PDF with selectable text and meets the size, page and character limits. |
| HTTP 503 | Set `GEMINI_API_KEY` in `backend/.env` and restart FastAPI. |
| HTTP 502 | Check Gemini credentials, model access, quota and connectivity. |
| Drafts seem to have disappeared | Use the same browser profile, site origin and connected address or return to guest mode. |
| Publishing is disabled | Connect a wallet, configure `NEXT_PUBLIC_REGISTRY_ID` and restart Next.js. |

## Roadmap

- Verify live Gemini responses and wallet-signed Testnet publishing.
- Index published registry entries in the marketplace.
- Implement Research AI and DataMind AI.
- Add document retrieval with PostgreSQL and pgvector.
- Add escrow, refunds and verified reviews for paid tasks.
