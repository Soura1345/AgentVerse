import os
import threading
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app import (
    auth,
    catalog,
    dashboard,
    document_agent,
    jobs,
    lab,
    operations,
    orders,
    reports,
    support,
    trust,
    workspace,
)
from app.uploads import BodyLimit


@asynccontextmanager
async def lifespan(app):
    if orders.REGISTRY:
        from fastapi.concurrency import run_in_threadpool

        await run_in_threadpool(orders.preflight)
    # Local SQLite demos have no process supervisor.
    stop = threading.Event()
    if (
        not any(os.getenv(k) for k in ("DATABASE_URL", "VERCEL"))
        and os.getenv("APP_ENV") != "production"
    ):
        threading.Thread(target=jobs.serve, args=(stop,), daemon=True).start()
    try:
        yield
    finally:
        stop.set()


app = FastAPI(
    lifespan=lifespan,
    title="AgentVerse API",
    description="Decentralized AI Agent Marketplace",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[]
    if os.getenv("APP_ENV") in ("production", "preview")
    else [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:3001",
        "http://127.0.0.1:3001",
        "https://localhost:3001",
        "https://127.0.0.1:3001",
    ],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["*"],
)


@app.middleware("http")
async def session_guard(request: Request, call_next):
    path = request.url.path.removeprefix("/api")
    if (
        path.startswith("/auth/")
        and (os.getenv("VERCEL") or os.getenv("APP_ENV") == "production")
        and request.url.scheme != "https"
        and not (
            os.getenv("VERCEL") and request.headers.get("x-forwarded-proto") == "https"
        )
    ):
        return JSONResponse({"detail": "HTTPS required."}, status_code=403)
    if (
        request.method not in {"HEAD", "GET", "OPTIONS"}
        and auth.COOKIE in request.cookies
    ) and request.headers.get("origin") != "https://" + os.getenv(
        "SEP10_WEB_AUTH_DOMAIN", ""
    ):
        return JSONResponse({"detail": "Invalid request origin."}, status_code=403)
    response = await call_next(request)
    if path.startswith(
        (
            "/auth/",
            "/network",
            "/agents",
            "/community",
            "/orders",
            "/studio",
            "/preferences",
            "/dashboard/",
            "/workflows",
            "/workflow-runs",
            "/playground/",
        )
    ):
        response.headers["Cache-Control"] = "no-store"
    return response


app.get("/.well-known/stellar.toml", include_in_schema=False)(auth.metadata)
for feature in (workspace, lab):
    app.include_router(feature.router)
    app.include_router(feature.router, prefix="/api", include_in_schema=False)
app.include_router(support.router)
app.include_router(support.router, prefix="/api", include_in_schema=False)
app.include_router(trust.router)
app.include_router(trust.router, prefix="/api", include_in_schema=False)
app.include_router(reports.router)
app.include_router(reports.router, prefix="/api", include_in_schema=False)
app.include_router(dashboard.router)
app.include_router(dashboard.router, prefix="/api", include_in_schema=False)
app.include_router(catalog.router)
app.include_router(catalog.router, prefix="/api", include_in_schema=False)
app.include_router(auth.router)
app.include_router(auth.router, prefix="/api", include_in_schema=False)
app.include_router(orders.router)
# Vercel forwards /api intact, while the local Next.js proxy strips it.
app.include_router(orders.router, prefix="/api", include_in_schema=False)
if (
    not orders.REGISTRY
    and not os.getenv("VERCEL")
    and os.getenv("APP_ENV") != "production"
):
    app.include_router(document_agent.router)


@app.get("/")
def home():
    return {
        "project": "AgentVerse",
        "status": "Running",
        "blockchain": "Stellar",
        "network": "Testnet",
    }


@app.get("/health")
@app.get("/api/health", include_in_schema=False)
def health():
    return {"status": "healthy"}


app.add_middleware(BodyLimit)
app.middleware("http")(operations.trace)
