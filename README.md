# AgentVerse

**An AI agent marketplace prototype built for Stellar Testnet.**

AgentVerse lets users explore AI services through a Next.js storefront. The first service, Document AI, takes a PDF and either summarizes it or answers a question with page references. The long-term goal is to let developers publish agents and earn XLM when customers accept completed work.

## Project status

| Component | Current state |
| --- | --- |
| FastAPI | The home, health, agent listings and API documentation routes have returned HTTP 200 locally. |
| Document AI | Starter implementation with offline tests. Live Gemini responses still need verification. |
| Marketplace | Three sample listings with illustrative XLM prices. Document AI is currently accessed through the API. |
| Stellar wallets | Multi-wallet connection and Testnet balance UI are under development. |
| PostgreSQL | The pgvector extension is enabled locally. Document AI does not use vector search yet. |
| Soroban | Agent registration, escrow, refunds and reputation are planned. |

The demo runs locally. It does not collect payments or require a funded wallet to analyze PDFs.

## How Document AI works

```mermaid
flowchart TD
    A[PDF and optional question] --> B[FastAPI upload endpoint]
    B --> C[Validate PDF and extract text with pypdf]
    C --> D{Question supplied?}
    D -->|Yes| E[Ask Gemini to answer from the PDF]
    D -->|No| F[Ask Gemini for a short summary]
    E --> G[Return JSON with page count and answer]
    F --> G
```

LangGraph runs the extraction and generation steps. Each request is independent. The model receives the extracted text with page numbers and is instructed to flag questions the document cannot answer. Check generated references against the original PDF.

## Run locally

Start in the repository root. The examples use macOS or Linux shell commands. You need Python 3.12 or 3.13 and Node.js with npm for the frontend. The Document AI demo runs without Docker, a wallet or the Stellar CLI.

### 1. Prepare the backend

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
```

If you already have a virtual environment, skip its creation. If you are using the standalone Document AI starter, install its dependencies with `python -m pip install -r document-requirements.txt`.

The demo expects these files under `backend/`:

| File | Role |
| --- | --- |
| `app/main.py` | FastAPI application |
| `app/document_agent.py` | PDF extraction, LangGraph workflow and API router |
| `test_document.py` | Offline smoke test |
| `sample.pdf` | Two-page test document |

If the document route is missing, add the following import to `app/main.py` and register the router once, after creating the FastAPI app.

```python
from app.document_agent import router as document_router

# Place this line after app = FastAPI(...)
app.include_router(document_router)
```

### 2. Run the offline smoke test

From `backend/`, run:

```bash
python test_document.py
```

The test uses a simulated Gemini response. It checks text extraction, summary and question modes, invalid files and the upload size limit. A passing test does not confirm live Gemini access.

### 3. Configure Gemini and start FastAPI

Create a [Gemini API key](https://aistudio.google.com/apikey). Add these settings to `backend/.env`, keeping any existing entries:

```dotenv
GEMINI_API_KEY=replace_with_your_own_key
GEMINI_MODEL=gemini-3.6-flash
```

Use a model available to your account. Keep the key on the backend and exclude all local environment files from Git. Restart the server after changing the settings.

```bash
python -m uvicorn app.main:app --reload
```

Leave the server running. Open [Swagger UI](http://127.0.0.1:8000/docs), expand **POST /documents/analyze**, select **Try it out**, choose a PDF and click **Execute**. Leave the question blank for a summary.

### 4. Try a question from Terminal

Open a second terminal **at the repository root**. Check that the sample file exists before uploading it.

```bash
ls -l backend/sample.pdf
curl -sS http://127.0.0.1:8000/documents/analyze \
  -F "file=@backend/sample.pdf" \
  -F "question=How much does DataMind AI cost?"
```

The sample PDF lists DataMind AI at **10 XLM on page 2**. An example response is:

```json
{
  "mode": "qa",
  "pages": 2,
  "empty_pages": [],
  "answer": "DataMind AI costs 10 XLM per analysis [p. 2]."
}
```

For a summary, omit the question:

```bash
curl -sS http://127.0.0.1:8000/documents/analyze -F "file=@backend/sample.pdf"
```

### 5. Start the frontend

In a separate terminal at the repository root:

```bash
cd frontend
npm install
npm run dev -- --hostname 127.0.0.1 --port 3001
```

Open [AgentVerse](http://127.0.0.1:3001). To try the wallet interface, select **Connect Wallet** and choose a supported Stellar wallet. Use Testnet for development. The marketplace cards are previews.

### 6. Optional database services

For database development, start Docker Desktop and set `POSTGRES_PASSWORD` in the repository root `.env`. Keep the existing password if the database is already initialized. This file is separate from `backend/.env`.

```bash
docker compose up -d
docker compose ps
docker exec -it agentverse_postgres psql -U agentverse -d agentverse_db \
  -c "CREATE EXTENSION IF NOT EXISTS vector;"
```

## API reference

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/` | Project information |
| GET | `/health` | Check that the API is running |
| GET | `/agents` | List sample agents |
| POST | `/documents/analyze` | Upload a PDF as multipart form data with required `file` and optional `question` |
| GET | `/docs` | Interactive API documentation |

## Limits and privacy

- Use trusted, non-confidential PDFs. The backend sends the extracted document text and question to Gemini. API charges and quotas may apply.
- The starter accepts unencrypted PDFs up to 5 MiB, 25 pages and 50,000 extracted characters. Questions can contain up to 1,000 characters.
- Image-only scans need OCR. Check `empty_pages` for pages without extractable text.
- Keep the API local until authentication, rate limits and upload protections are in place. Never commit API keys, wallet secrets or recovery phrases.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| `curl: (26)` | From the project root use `@backend/sample.pdf`. From inside `backend/` use `@sample.pdf`. Check the file with `ls`. |
| Document endpoint returns 404 | Check the router registration in `app/main.py` and restart FastAPI. |
| HTTP 422 | Check that the file field is named `file` and the PDF contains selectable text. |
| HTTP 503 | Check `GEMINI_API_KEY` in `backend/.env` and restart the server. |
| HTTP 502 | Check model access, API quota, credentials and connectivity. |
| Frontend cannot call the API | Ensure the exact frontend origin, including the port, is in the FastAPI CORS allowlist. |

## Roadmap

- [ ] Connect the Document AI marketplace card to an upload and question interface.
- [ ] Add document retrieval with PostgreSQL and pgvector.
- [ ] Build Research and Data Analysis agents.
- [ ] Verify wallet ownership and Testnet selection before signing.
- [ ] Implement and test a Soroban agent registry, escrow, refunds and verified reviews.
- [ ] Add multi-agent task planning and customer-approved revenue sharing.
