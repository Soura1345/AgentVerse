"""Run the real demo API with isolated storage for Playwright."""
import os
from pathlib import Path
from tempfile import TemporaryDirectory

import uvicorn


if __name__ == "__main__":
    os.environ.update(
        PYTHON_DOTENV_DISABLED="1", DATABASE_URL="", REGISTRY_ID="",
        AGENT_PUBLISHER="", GEMINI_API_KEY="", APP_ENV="test",
        VERCEL="", VERCEL_ENV="",
    )
    from app.main import app
    from app import orders
    from migrate import migrate

    with TemporaryDirectory() as folder:
        orders.DB = Path(folder) / "orders.sqlite"
        migrate(orders.DB)
        uvicorn.run(app, host="127.0.0.1", port=8017)
