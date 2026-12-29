"""Application configuration loaded from environment variables."""

from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path
from typing import List

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parents[2]
ROOT_DIR = BASE_DIR.parent

load_dotenv(ROOT_DIR / ".env")
load_dotenv(BASE_DIR / ".env")


class Settings:
    """Typed configuration container for CausalX AI backend."""

    app_name: str = os.getenv("CAUSALX_APP_NAME", "CausalX AI")
    app_version: str = "1.0.0"
    env: str = os.getenv("CAUSALX_ENV", "development")
    host: str = os.getenv("CAUSALX_HOST", "127.0.0.1")
    port: int = int(os.getenv("CAUSALX_PORT", "8000"))
    log_level: str = os.getenv("CAUSALX_LOG_LEVEL", "INFO")

    database_url: str = os.getenv(
        "CAUSALX_DATABASE_URL",
        f"sqlite:///{(BASE_DIR / 'causalx.db').as_posix()}",
    )

    cors_origins_raw: str = os.getenv(
        "CAUSALX_CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173",
    )

    llm_provider: str = os.getenv("CAUSALX_LLM_PROVIDER", "deterministic").lower().strip()
    llm_model: str = os.getenv("CAUSALX_LLM_MODEL", "gpt-4o-mini").strip()
    llm_api_key: str = os.getenv("CAUSALX_LLM_API_KEY", "").strip()
    llm_base_url: str = os.getenv("CAUSALX_LLM_BASE_URL", "").strip()
    llm_temperature: float = float(os.getenv("CAUSALX_LLM_TEMPERATURE", "0.1"))

    max_investigation_loops: int = int(os.getenv("CAUSALX_MAX_INVESTIGATION_LOOPS", "3"))
    strict_read_only: bool = os.getenv("CAUSALX_STRICT_READ_ONLY", "true").lower() == "true"
    redact_sensitive_data: bool = os.getenv("CAUSALX_REDACT_SENSITIVE_DATA", "true").lower() == "true"

    scenarios_dir: Path = Path(
        os.getenv("CAUSALX_SCENARIOS_DIR", str(ROOT_DIR / "data" / "scenarios"))
    ).resolve()

    uploaded_scenarios_dir: Path = (BASE_DIR / "uploads" / "scenarios").resolve()

    # Session & Authentication Controls (never hardcode production credentials or keys)
    session_ttl_hours: int = max(1, int(os.getenv("CAUSALX_SESSION_TTL_HOURS", "8")))
    session_cookie_name: str = os.getenv("CAUSALX_SESSION_COOKIE_NAME", "causalx_session").strip()
    csrf_cookie_name: str = os.getenv("CAUSALX_CSRF_COOKIE_NAME", "causalx_csrf").strip()
    session_pepper: str = os.getenv("CAUSALX_SESSION_PEPPER", "").strip()
    cookie_secure_raw: str = os.getenv("CAUSALX_COOKIE_SECURE", "").strip().lower()
    bootstrap_admin_name: str = os.getenv("CAUSALX_BOOTSTRAP_ADMIN_NAME", "").strip()
    bootstrap_admin_email: str = os.getenv("CAUSALX_BOOTSTRAP_ADMIN_EMAIL", "").strip().lower()
    bootstrap_admin_password: str = os.getenv("CAUSALX_BOOTSTRAP_ADMIN_PASSWORD", "")

    # Shared read-only demo account (uses real Argon2id + HttpOnly session + CSRF).
    # Automatically disabled whenever CAUSALX_ENV=production regardless of CAUSALX_ENABLE_DEMO_ACCOUNT.
    demo_account_enabled_raw: str = os.getenv("CAUSALX_ENABLE_DEMO_ACCOUNT", "true").strip().lower()
    demo_account_name: str = os.getenv("CAUSALX_DEMO_NAME", "Shared Demo Reviewer").strip()
    demo_account_email: str = os.getenv("CAUSALX_DEMO_EMAIL", "demo@causalx.ai").strip().lower()
    demo_account_password: str = os.getenv("CAUSALX_DEMO_PASSWORD", "CausalXDemo@2026")

    @property
    def is_production(self) -> bool:
        return self.env.strip().lower() == "production"

    @property
    def demo_account_enabled(self) -> bool:
        if self.is_production:
            return False
        return self.demo_account_enabled_raw in {"true", "1", "yes"}

    @property
    def cookie_secure(self) -> bool:
        if self.cookie_secure_raw in {"true", "1", "yes"}:
            return True
        if self.cookie_secure_raw in {"false", "0", "no"}:
            return False
        return self.env.lower() == "production"

    @property
    def cors_origins(self) -> List[str]:
        return [o.strip() for o in self.cors_origins_raw.split(",") if o.strip()]

    @property
    def effective_llm_mode(self) -> str:
        """Return active reasoning mode without ever leaking credentials."""
        if self.llm_provider in {"openai", "openai_compatible", "gemini"} and self.llm_api_key:
            return f"llm:{self.llm_provider}"
        return "deterministic_local"


@lru_cache
def get_settings() -> Settings:
    return Settings()
