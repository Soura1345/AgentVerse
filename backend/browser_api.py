"""Run the real demo API with isolated storage for Playwright."""

import os
from pathlib import Path
from tempfile import TemporaryDirectory

import uvicorn

if __name__ == "__main__":
    os.environ.update(
        PYTHON_DOTENV_DISABLED="1",
        DATABASE_URL="",
        REGISTRY_ID="",
        ESCROW_V2_ID="",
        AGENT_PUBLISHER="",
        GEMINI_API_KEY="offline",
        GEMINI_MODEL="primary",
        GEMINI_FALLBACK_MODEL="backup",
        APP_ENV="test",
        VERCEL="",
        VERCEL_ENV="",
    )
    from stellar_sdk import Keypair

    os.environ.update(
        SEP10_HOME_DOMAIN="wallet.test",
        SEP10_WEB_AUTH_DOMAIN="wallet.test",
        SEP10_SIGNING_SEED=Keypair.random().secret,
    )
    from app import auth, orders
    from app.main import app
    from migrate import migrate

    from app import document_agent
    from types import SimpleNamespace

    class FakeGemini:
        def __init__(self, model, **kwargs):
            self.name = model

        def invoke(self, messages):
            if self.name == "primary":
                raise TimeoutError()
            return SimpleNamespace(text="Synthetic fallback [p. 2]")

    document_agent.ChatGoogleGenerativeAI = FakeGemini
    # The isolated test server uses real SEP-10 signatures without contacting Horizon.
    auth.authority = lambda account: (1, [auth.Ed25519PublicKeySigner(account, 1)])
    with TemporaryDirectory() as folder:
        orders.DB = Path(folder) / "orders.sqlite"
        migrate(orders.DB)
        uvicorn.run(app, host="127.0.0.1", port=8017)
