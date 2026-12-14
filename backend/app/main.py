from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(
    title="AgentVerse API",
    description="Decentralized AI Agent Marketplace",
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["*"],
)


@app.get("/")
def home():
    return {
        "project": "AgentVerse",
        "status": "Running",
        "blockchain": "Stellar",
        "network": "Testnet"
    }


@app.get("/health")
def health():
    return {"status": "healthy"}


@app.get("/agents")
def get_agents():
    return [
        {
            "id": 1,
            "name": "Research AI",
            "price": 5,
            "currency": "XLM",
            "category": "Research"
        },
        {
            "id": 2,
            "name": "DataMind AI",
            "price": 10,
            "currency": "XLM",
            "category": "Data Analysis"
        },
        {
            "id": 3,
            "name": "Document AI",
            "price": 3,
            "currency": "XLM",
            "category": "Document Processing"
        }
    ]