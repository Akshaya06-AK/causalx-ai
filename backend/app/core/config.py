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
