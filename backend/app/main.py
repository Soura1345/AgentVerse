import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app import orders

app = FastAPI(
    title="AgentVerse API",
    description="Decentralized AI Agent Marketplace",
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:3001",
        "http://127.0.0.1:3001",
        "https://localhost:3001",
        "https://127.0.0.1:3001"
    ],
    allow_credentials=True,

    allow_methods=[
        "GET", 
        "POST", 
        "PUT", 
        "DELETE"
    ],

    allow_headers=["*"],
)

app.include_router(orders.router)
# Vercel forwards /api intact, while the local Next.js proxy strips it.
app.include_router(orders.router, prefix="/api", include_in_schema=False)
if not orders.REGISTRY and not os.getenv("VERCEL") and os.getenv("APP_ENV") != "production":
    app.include_router(orders.document_agent.router)


@app.get("/")
def home():
    return {
        "project": "AgentVerse",
        "status": "Running",
        "blockchain": "Stellar",
        "network": "Testnet"
    }


@app.get("/health")
@app.get("/api/health", include_in_schema=False)
def health():
    return {
        "status": "healthy"
    }
