"""Pytest configuration for CausalX AI backend tests."""

import os

# Disable external LangSmith network tracing during local test runs
os.environ.setdefault("LANGCHAIN_TRACING_V2", "false")
os.environ.setdefault("LANGSMITH_TRACING", "false")
