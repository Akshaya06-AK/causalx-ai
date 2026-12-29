"""FastAPI application entrypoint for CausalX AI."""

from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.auth_routes import admin_router, auth_router
from app.api.routes import public_router, router as api_router
from app.core.auth import bootstrap_admin_from_env, ensure_demo_account
from app.core.config import get_settings
from app.core.logging import logger
from app.db.database import SessionLocal, init_db


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    with SessionLocal() as db:
        bootstrap_admin_from_env(db)
        ensure_demo_account(db)
    settings = get_settings()
    logger.info(
        "CausalX AI v%s initialized | mode=%s | strict_read_only=%s | scenarios_dir=%s",
        settings.app_version,
        settings.effective_llm_mode,
        settings.strict_read_only,
        settings.scenarios_dir,
    )
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="CausalX AI API",
        version=settings.app_version,
        description=(
            "Autonomous Multi-Agent Incident Forensics & Root Cause Intelligence API. "
            "Strictly read-only against investigated systems with human-in-the-loop approval."
        ),
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["*"],
    )

    app.include_router(public_router)
    app.include_router(auth_router)
    app.include_router(admin_router)
    app.include_router(api_router)

    @app.get("/", tags=["Root"])
    def root():
        return {
            "app": settings.app_name,
            "version": settings.app_version,
            "docs": "/docs",
            "health": "/api/health",
            "strict_read_only": settings.strict_read_only,
        }

    return app


app = create_app()
