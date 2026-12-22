"""Loopback-only preview API with an ephemeral authentication signer for browser recovery."""

import os, uvicorn
from stellar_sdk import Keypair

if __name__ == "__main__":
    if os.getenv("APP_ENV") != "preview" or os.getenv("PYTHON_DOTENV_DISABLED") != "1":
        raise SystemExit("Use only an isolated Testnet preview")
    os.environ.update(
        SEP10_SIGNING_SEED=Keypair.random().secret,
        SEP10_HOME_DOMAIN="candidate.test",
        SEP10_WEB_AUTH_DOMAIN="candidate.test",
        GEMINI_API_KEY="",
    )
    from app.main import app

    uvicorn.run(app, host="127.0.0.1", port=8029, access_log=False, log_level="error")
