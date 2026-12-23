"""Reusable strictly read-only evidence retrieval tools across platform domains."""

from __future__ import annotations

from typing import Any, Dict, List

from app.tools.read_only_base import EvidenceAdapter


class LogsAdapter(EvidenceAdapter):
    tool_name = "read_platform_logs"
    source_type = "logs"
    source_system = "central_observability_logs"
    default_reliability = 0.88

    def _fetch(self, params: Dict[str, Any]) -> List[Dict[str, Any]]:
        logs = self._dataset.get("logs", [])
        service_filter = params.get("service")
        items: List[Dict[str, Any]] = []
        for entry in logs:
            if service_filter and entry.get("service") != service_filter:
                continue
            level = str(entry.get("level", "INFO")).upper()
            service = entry.get("service", "unknown")
            message = entry.get("message", "")
            items.append(
                {
                    "source_system": entry.get("source_system", self.source_system),
                    "timestamp": entry.get("timestamp", ""),
                    "reliability_score": 0.92 if level in {"ERROR", "CRITICAL"} else 0.84,
                    "title": f"[{level}] {service} log event",
                    "summary": message,
                    "raw_excerpt": entry,
                }
            )
        return items


class MetricsAdapter(EvidenceAdapter):
    tool_name = "read_telemetry_metrics"
    source_type = "metrics"
    source_system = "timeseries_metrics_store"
    default_reliability = 0.94

    def _fetch(self, params: Dict[str, Any]) -> List[Dict[str, Any]]:
        metrics = self._dataset.get("metrics", {})
        series_list = metrics.get("series", []) if isinstance(metrics, dict) else []
        items: List[Dict[str, Any]] = []
        for s in series_list:
            name = s.get("name", "unnamed_metric")
            unit = s.get("unit", "")
            baseline = s.get("baseline", [])
            incident = s.get("incident_window", [])
            b_avg = sum(baseline) / len(baseline) if baseline else 0.0
            i_avg = sum(incident) / len(incident) if incident else 0.0
            items.append(
                {
                    "source_system": s.get("source_system", self.source_system),
                    "timestamp": s.get("anomaly_timestamp") or metrics.get("window_start", ""),
                    "reliability_score": 0.95,
                    "title": f"Metric series: {name}",
                    "summary": (
                        f"{s.get('service', 'platform')} metric '{name}' baseline avg={b_avg:.2f}{unit} "
                        f"vs observed avg={i_avg:.2f}{unit}."
                    ),
                    "raw_excerpt": s,
                }
            )
        return items


class SchemaRegistryAdapter(EvidenceAdapter):
    tool_name = "read_schema_registry"
    source_type = "schemas"
    source_system = "enterprise_schema_registry"
    default_reliability = 0.96

    def _fetch(self, params: Dict[str, Any]) -> List[Dict[str, Any]]:
        schemas = self._dataset.get("schemas", [])
        items: List[Dict[str, Any]] = []
        for s in schemas:
            entity = s.get("entity", "unknown_entity")
            prev_v = s.get("previous_version", "?")
            curr_v = s.get("current_version", "?")
            items.append(
                {
                    "source_system": s.get("source_system", self.source_system),
                    "timestamp": s.get("changed_at", ""),
                    "reliability_score": 0.96,
                    "title": f"Schema record: {entity} ({prev_v} -> {curr_v})",
                    "summary": s.get("change_summary", f"Schema version recorded for {entity}."),
                    "raw_excerpt": s,
                }
            )
        return items


class ConfigHistoryAdapter(EvidenceAdapter):
    tool_name = "read_config_history"
    source_type = "configs"
    source_system = "config_control_plane"
    default_reliability = 0.95

    def _fetch(self, params: Dict[str, Any]) -> List[Dict[str, Any]]:
        configs = self._dataset.get("configs", [])
        items: List[Dict[str, Any]] = []
        for c in configs:
            key = c.get("key", "config")
            service = c.get("service", "platform")
            items.append(
                {
                    "source_system": c.get("source_system", self.source_system),
                    "timestamp": c.get("changed_at", ""),
                    "reliability_score": 0.95,
                    "title": f"Config change: {service}.{key}",
                    "summary": (
                        f"{service} changed '{key}' from '{c.get('old_value')}' to '{c.get('new_value')}' "
                        f"(change_id={c.get('change_id', 'n/a')})."
                    ),
                    "raw_excerpt": c,
                }
            )
        return items


class CodeChangesAdapter(EvidenceAdapter):
    tool_name = "read_code_changes"
    source_type = "commits"
    source_system = "git_change_audit"
    default_reliability = 0.93

    def _fetch(self, params: Dict[str, Any]) -> List[Dict[str, Any]]:
        commits = self._dataset.get("commits", [])
        items: List[Dict[str, Any]] = []
        for c in commits:
            sha = str(c.get("commit_id", "unknown"))[:10]
            service = c.get("service", "platform")
            items.append(
                {
                    "source_system": c.get("source_system", self.source_system),
                    "timestamp": c.get("timestamp", ""),
                    "reliability_score": 0.93,
                    "title": f"Code change {sha} ({service})",
                    "summary": c.get("message", "Commit record retrieved."),
                    "raw_excerpt": c,
                }
            )
        return items


class DataQualityAdapter(EvidenceAdapter):
    tool_name = "read_data_quality_profiles"
    source_type = "data_quality"
    source_system = "data_quality_profiler"
    default_reliability = 0.94

    def _fetch(self, params: Dict[str, Any]) -> List[Dict[str, Any]]:
        dq_entries = self._dataset.get("data_quality", [])
        items: List[Dict[str, Any]] = []
        for d in dq_entries:
            table = d.get("dataset", "unknown_dataset")
            items.append(
                {
                    "source_system": d.get("source_system", self.source_system),
                    "timestamp": d.get("profiled_at", ""),
                    "reliability_score": 0.94,
                    "title": f"DQ profile: {table}",
                    "summary": d.get("summary", f"Quality profile for {table}."),
                    "raw_excerpt": d,
                }
            )
        return items


class DependencyTopologyAdapter(EvidenceAdapter):
    tool_name = "read_service_topology"
    source_type = "topology"
    source_system = "service_dependency_catalog"
    default_reliability = 0.91

    def _fetch(self, params: Dict[str, Any]) -> List[Dict[str, Any]]:
        topo = self._dataset.get("service_topology", {})
        edges = topo.get("edges", []) if isinstance(topo, dict) else []
        nodes = topo.get("nodes", []) if isinstance(topo, dict) else []
        if not nodes and not edges:
            return []
        return [
            {
                "source_system": self.source_system,
                "timestamp": topo.get("snapshot_at", ""),
                "reliability_score": 0.91,
                "title": f"Service topology ({len(nodes)} services, {len(edges)} dependencies)",
                "summary": "Read-only snapshot of upstream/downstream dependencies across platform services.",
                "raw_excerpt": topo,
            }
        ]


class TicketsAdapter(EvidenceAdapter):
    tool_name = "read_incident_tickets"
    source_type = "tickets"
    source_system = "itsm_ticket_readonly"
    default_reliability = 0.72

    def _fetch(self, params: Dict[str, Any]) -> List[Dict[str, Any]]:
        tickets = self._dataset.get("tickets", [])
        items: List[Dict[str, Any]] = []
        for t in tickets:
            items.append(
                {
                    "source_system": t.get("source_system", self.source_system),
                    "timestamp": t.get("created_at", ""),
                    "reliability_score": 0.72,
                    "title": f"Ticket {t.get('ticket_id', 'TKT')}: {t.get('title', '')}",
                    "summary": t.get("body", ""),
                    "raw_excerpt": t,
                }
            )
        return items


class AuthAuditAdapter(EvidenceAdapter):
    tool_name = "read_auth_audit_logs"
    source_type = "auth_audit"
    source_system = "iam_audit_stream"
    default_reliability = 0.95

    def _fetch(self, params: Dict[str, Any]) -> List[Dict[str, Any]]:
        audits = self._dataset.get("auth_audit", [])
        items: List[Dict[str, Any]] = []
        for a in audits:
            items.append(
                {
                    "source_system": a.get("source_system", self.source_system),
                    "timestamp": a.get("timestamp", ""),
                    "reliability_score": 0.95,
                    "title": f"IAM audit: {a.get('principal', 'principal')} -> {a.get('action', 'action')} ({a.get('outcome', 'UNKNOWN')})",
                    "summary": a.get("details", ""),
                    "raw_excerpt": a,
                }
            )
        return items


def build_tool_registry(dataset: Dict[str, Any]) -> Dict[str, EvidenceAdapter]:
    """Instantiate all read-only evidence adapters for a given investigation target."""
    adapters: List[EvidenceAdapter] = [
        MetricsAdapter(dataset),
        LogsAdapter(dataset),
        SchemaRegistryAdapter(dataset),
        ConfigHistoryAdapter(dataset),
        CodeChangesAdapter(dataset),
        DataQualityAdapter(dataset),
        DependencyTopologyAdapter(dataset),
        AuthAuditAdapter(dataset),
        TicketsAdapter(dataset),
    ]
    return {a.source_type: a for a in adapters}
