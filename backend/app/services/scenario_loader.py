"""Loads built-in and custom uploaded scenario evidence datasets."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, List, Optional

from app.core.config import get_settings
from app.core.security import validate_identifier
from app.models.schemas import ScenarioSummary

_SOURCE_KEYS = (
    "metrics",
    "logs",
    "schemas",
    "configs",
    "commits",
    "data_quality",
    "auth_audit",
    "service_topology",
    "tickets",
)


def _summarize_scenario(data: Dict[str, Any], is_custom: bool = False) -> ScenarioSummary:
    available: List[str] = []
    missing = list(data.get("missing_sources", []))
    for key in _SOURCE_KEYS:
        val = data.get(key)
        mapped = "topology" if key == "service_topology" else key
        if val and mapped not in missing:
            available.append(mapped)

    topo = data.get("service_topology", {})
    nodes = topo.get("nodes", []) if isinstance(topo, dict) else []
    sig = data.get("signal", {})

    return ScenarioSummary(
        scenario_id=str(data["scenario_id"]),
        name=str(data.get("name", data["scenario_id"])),
        description=str(data.get("description", "")),
        suggested_category=str(data.get("suggested_category", "auto_detect")),
        severity=data.get("severity", "high"),
        signal_title=str(sig.get("title", data.get("name", "Signal"))),
        available_sources=available,
        missing_sources=missing,
        components_count=len(nodes),
        is_custom=is_custom,
    )


def _iter_scenario_files() -> List[tuple[Path, bool]]:
    settings = get_settings()
    files: List[tuple[Path, bool]] = []
    if settings.scenarios_dir.exists():
        for p in sorted(settings.scenarios_dir.glob("*.json")):
            files.append((p, False))
    if settings.uploaded_scenarios_dir.exists():
        for p in sorted(settings.uploaded_scenarios_dir.glob("*.json")):
            files.append((p, True))
    return files


def list_scenarios() -> List[ScenarioSummary]:
    items: List[ScenarioSummary] = []
    for path, is_custom in _iter_scenario_files():
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            if "scenario_id" in data:
                items.append(_summarize_scenario(data, is_custom=is_custom))
        except Exception:
            continue
    return items


def load_scenario(scenario_id: str) -> Optional[Dict[str, Any]]:
    safe_id = validate_identifier(scenario_id)
    for path, _ in _iter_scenario_files():
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            if data.get("scenario_id") == safe_id:
                return data
        except Exception:
            continue
    return None


def save_custom_scenario(payload: Dict[str, Any]) -> ScenarioSummary:
    """Persist a user-uploaded scenario dataset safely without rewriting agent code."""
    settings = get_settings()
    settings.uploaded_scenarios_dir.mkdir(parents=True, exist_ok=True)
    scenario_id = validate_identifier(payload.get("scenario_id", "custom_incident"))
    payload["scenario_id"] = scenario_id
    target = settings.uploaded_scenarios_dir / f"{scenario_id}.json"
    target.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return _summarize_scenario(payload, is_custom=True)
