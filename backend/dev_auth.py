"""Loopback SEP-10 development server with an ephemeral signer and database."""

import os
from pathlib import Path
from tempfile import TemporaryDirectory

import uvicorn
from stellar_sdk import Keypair

if __name__ == "__main__":
    os.environ.update(
        PYTHON_DOTENV_DISABLED="1",
        DATABASE_URL="",
        REGISTRY_ID="",
        ESCROW_V2_ID="",
        AGENT_PUBLISHER="",
        GEMINI_API_KEY="",
        APP_ENV="development",
        VERCEL="",
        VERCEL_ENV="",
        SEP10_HOME_DOMAIN="localhost:3001",
        SEP10_WEB_AUTH_DOMAIN="localhost:3001",
        SEP10_SIGNING_SEED=Keypair.random().secret,
    )
    from app import orders
    from app.main import app
    from migrate import migrate

    with TemporaryDirectory() as folder:
        orders.DB = Path(folder) / "development.sqlite"
        migrate(orders.DB)
        uvicorn.run(app, host="127.0.0.1", port=8018)
