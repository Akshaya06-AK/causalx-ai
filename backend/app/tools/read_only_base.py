"""Strictly read-only evidence adapter base class and registry."""

from __future__ import annotations

import time
from abc import ABC, abstractmethod
from datetime import datetime, timezone
from typing import Any, Callable, Dict, List, Optional, Tuple

from app.core.config import get_settings
from app.core.security import sanitize_value
from app.models.schemas import EvidenceItem, ToolCallRecord


class ReadOnlyViolationError(PermissionError):
    """Raised if any component attempts a mutating operation on an investigated system."""


class EvidenceAdapter(ABC):
    """Abstract strictly read-only evidence source adapter."""

    tool_name: str
    source_type: str
    source_system: str
    default_reliability: float = 0.85

    def __init__(self, dataset: Dict[str, Any]) -> None:
        self._dataset = dataset
        self._settings = get_settings()

    def execute_read_only(
        self,
        *,
        agent_name: str,
        call_id: str,
        rationale: str,
        params: Optional[Dict[str, Any]] = None,
        next_evidence_id: Callable[[], str],
    ) -> Tuple[List[EvidenceItem], ToolCallRecord, bool, str]:
        """Execute a read-only inspection with automatic secret masking and prompt-injection defense."""
        start = time.perf_counter()
        params = params or {}
        now_iso = datetime.now(timezone.utc).isoformat()

        # Block any accidental write-intent parameter
        forbidden = {"write", "delete", "update", "mutate", "execute", "deploy", "sql_exec", "shell"}
        if any(k.lower() in forbidden for k in params.keys()):
            raise ReadOnlyViolationError(
                f"Tool {self.tool_name} rejected mutating parameter(s): {list(params.keys())}"
            )

        missing_sources = set(self._dataset.get("missing_sources", []))
        if self.source_type in missing_sources:
            elapsed = (time.perf_counter() - start) * 1000.0
            record = ToolCallRecord(
                call_id=call_id,
                agent_name=agent_name,
                tool_name=self.tool_name,
                mode="read_only",
                source_system=self.source_system,
                parameters=params,
                status="missing",
                records_returned=0,
                evidence_ids=[],
                rationale=rationale,
                duration_ms=round(elapsed, 2),
                timestamp=now_iso,
            )
            reason = (
                self._dataset.get("missing_source_reasons", {}).get(self.source_type)
                or f"Source '{self.source_type}' was unavailable or outside retention window during investigation."
            )
            return [], record, True, reason

        try:
            raw_items = self._fetch(params)
        except Exception as exc:
            elapsed = (time.perf_counter() - start) * 1000.0
            record = ToolCallRecord(
                call_id=call_id,
                agent_name=agent_name,
                tool_name=self.tool_name,
                mode="read_only",
                source_system=self.source_system,
                parameters=params,
                status="error",
                records_returned=0,
                evidence_ids=[],
                rationale=rationale,
                duration_ms=round(elapsed, 2),
                timestamp=now_iso,
            )
            return [], record, True, f"Read-only query failed for {self.source_type}: {exc}"

        evidence_items: List[EvidenceItem] = []
        ev_ids: List[str] = []
        for raw in raw_items:
            cleaned_payload, redactions, injections = sanitize_value(
                raw.get("raw_excerpt", {}),
                redact_secrets=self._settings.redact_sensitive_data,
            )
            cleaned_summary, s_red, s_inj = sanitize_value(
                raw.get("summary", ""),
                redact_secrets=self._settings.redact_sensitive_data,
            )
            cleaned_title, t_red, t_inj = sanitize_value(
                raw.get("title", ""),
                redact_secrets=self._settings.redact_sensitive_data,
            )
            all_redactions = sorted(set(redactions + s_red + t_red))
            all_injections = sorted(set(injections + s_inj + t_inj))

            ev_id = next_evidence_id()
            ev_ids.append(ev_id)
            evidence_items.append(
                EvidenceItem(
                    evidence_id=ev_id,
                    source_type=self.source_type,
                    source_system=str(raw.get("source_system") or self.source_system),
                    title=str(cleaned_title),
                    timestamp=str(raw.get("timestamp") or now_iso),
                    reliability_score=float(raw.get("reliability_score", self.default_reliability)),
                    summary=str(cleaned_summary),
                    raw_excerpt=cleaned_payload if isinstance(cleaned_payload, dict) else {"data": cleaned_payload},
                    security_flags=all_injections,
                    redactions_applied=all_redactions,
                    collected_by_tool=self.tool_name,
                )
            )

        elapsed = (time.perf_counter() - start) * 1000.0
        record = ToolCallRecord(
            call_id=call_id,
            agent_name=agent_name,
            tool_name=self.tool_name,
            mode="read_only",
            source_system=self.source_system,
            parameters=params,
            status="success" if evidence_items else "missing",
            records_returned=len(evidence_items),
            evidence_ids=ev_ids,
            rationale=rationale,
            duration_ms=round(elapsed, 2),
            timestamp=now_iso,
        )
        return evidence_items, record, len(evidence_items) == 0, (
            "" if evidence_items else f"No records returned from {self.source_type}."
        )

    @abstractmethod
    def _fetch(self, params: Dict[str, Any]) -> List[Dict[str, Any]]:
        """Read-only retrieval method implemented by each concrete adapter."""
