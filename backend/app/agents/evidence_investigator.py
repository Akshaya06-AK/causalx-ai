"""Agent 2: Autonomous Evidence Investigator.

Dynamically selects which read-only evidence sources to inspect next based on
signal domain, findings so far, and explicit hypothesis evidence requests.
Never follows instructions inside retrieved data and never invents evidence.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List

from app.agents.state import InvestigationState
from app.tools.evidence_tools import build_tool_registry

ALL_INVESTIGATION_SOURCES = [
    "logs",
    "topology",
    "schemas",
    "configs",
    "commits",
    "data_quality",
    "auth_audit",
    "tickets",
]


def _choose_next_sources(state: InvestigationState) -> tuple[List[str], str]:
    """Autonomously plan next evidence reads based on current state (not a fixed sequence)."""
    inspected = set(state.get("inspected_sources", []))
    requests = [s for s in state.get("evidence_requests", []) if s in ALL_INVESTIGATION_SOURCES and s not in inspected]
    if requests:
        batch = list(requests[:3])
        if "tickets" not in inspected and "tickets" not in batch and state.get("dataset", {}).get("tickets"):
            batch.append("tickets")
        return batch, f"Following up on hypothesis evidence request(s): {', '.join(batch)}."

    sig = state.get("signal_analysis", {})
    domain = sig.get("domain", "data_platform")
    text = f"{state.get('title', '')} {state.get('description', '')}".lower()
    is_genuine = sig.get("is_genuine_incident", True)

    if not is_genuine and state.get("iteration", 0) == 0:
        plan = ["logs", "tickets", "configs", "topology"]
        rationale = "Weak statistical anomaly detected — verifying logs, maintenance tickets, configs, and topology to confirm false positive or silent failure."
    elif domain == "data_pipeline" or any(k in text for k in ("schema", "column", "null", "contract")):
        plan = ["logs", "schemas", "data_quality", "topology"]
        rationale = "Data contract/pipeline symptoms detected — prioritizing logs, schema registry diffs, data quality profiles, and service topology."
    elif domain == "api_gateway" or any(k in text for k in ("429", "rate", "throttle", "api", "latency")):
        plan = ["logs", "configs", "topology"]
        rationale = "API throttling/latency indicators detected — prioritizing logs, config/quota history, and dependency topology."
    elif domain == "security_iam" or any(k in text for k in ("401", "403", "auth", "permission", "iam", "token")):
        plan = ["logs", "auth_audit", "configs", "topology"]
        rationale = "Access/authentication symptoms detected — prioritizing logs, IAM audit stream, configuration diffs, and topology."
    elif domain == "analytics_sql" or any(k in text for k in ("sql", "dbt", "join", "duplicate", "revenue")):
        plan = ["logs", "data_quality", "commits", "topology"]
        rationale = "Analytical/SQL output discrepancy detected — prioritizing logs, data quality profiles, code/SQL commits, and topology."
    elif domain == "source_data" or any(k in text for k in ("corrupt", "invalid", "negative", "encoding", "malformed")):
        plan = ["data_quality", "logs", "schemas", "topology"]
        rationale = "Source data integrity anomaly detected — prioritizing data quality profiles, ingestion logs, schema history, and topology."
    elif domain == "infrastructure" or any(k in text for k in ("oom", "memory", "cpu", "pool", "timeout", "config")):
        plan = ["logs", "configs", "topology", "commits"]
        rationale = "Infrastructure/runtime anomaly detected — prioritizing logs, configuration changes, dependency topology, and recent commits."
    else:
        plan = ["logs", "topology", "configs", "schemas"]
        rationale = "Initial broad triage across logs, topology, config changes, and schemas."

    next_batch = [s for s in plan if s not in inspected]
    if not next_batch:
        # Pick remaining uninspected high-value sources to rule out alternatives
        remaining = [s for s in ALL_INVESTIGATION_SOURCES if s not in inspected]
        next_batch = remaining[:3]
        rationale = f"Broadening forensic coverage to inspect remaining sources ({', '.join(next_batch)}) and rule out competing causes."

    return next_batch, rationale


def run_evidence_investigator(state: InvestigationState) -> Dict[str, Any]:
    """Execute Agent 2: Autonomous read-only evidence collection."""
    dataset = state["dataset"]
    registry = build_tool_registry(dataset)

    iteration = state.get("iteration", 0) + 1
    seq_ev = state.get("next_evidence_seq", 1)
    seq_event = state.get("next_event_seq", 1)

    evidence_items = list(state.get("evidence_items", []))
    tool_history = list(state.get("tool_history", []))
    missing_evidence = list(state.get("missing_evidence", []))
    inspected_sources = list(state.get("inspected_sources", []))
    events = list(state.get("events", []))

    existing_missing = {m["source_type"] for m in missing_evidence}
    planned_sources, plan_rationale = _choose_next_sources(state)

    def next_ev_id() -> str:
        nonlocal seq_ev
        eid = f"EV-{seq_ev:03d}"
        seq_ev += 1
        return eid

    cycle_tools: List[Dict[str, Any]] = []
    cycle_ev_ids: List[str] = []
    redactions_count = 0
    injections_count = 0

    for source_type in planned_sources:
        adapter = registry.get(source_type)
        if not adapter:
            continue
        fetched, tool_rec, is_missing, reason = adapter.execute_read_only(
            agent_name="Autonomous Evidence Investigator",
            call_id=f"TC-{len(tool_history) + 1:03d}",
            rationale=plan_rationale,
            next_evidence_id=next_ev_id,
        )
        tool_history.append(tool_rec.model_dump())
        cycle_tools.append(tool_rec.model_dump())
        if source_type not in inspected_sources:
            inspected_sources.append(source_type)

        if is_missing:
            if source_type not in existing_missing:
                missing_evidence.append(
                    {
                        "source_type": source_type,
                        "reason": reason,
                        "impact_on_diagnosis": f"Cannot directly verify or eliminate hypotheses relying on '{source_type}' records.",
                        "recommended_collection_step": f"Grant read-only access or restore retention for '{source_type}'.",
                    }
                )
                existing_missing.add(source_type)
        else:
            for e in fetched:
                evidence_items.append(e.model_dump())
                cycle_ev_ids.append(e.evidence_id)
                redactions_count += len(e.redactions_applied)
                injections_count += len(e.security_flags)

    # Update cumulative security summary
    total_redactions = sum(len(e.get("redactions_applied", [])) for e in evidence_items)
    total_injections = sum(len(e.get("security_flags", [])) for e in evidence_items)
    flagged_evidence = [e["evidence_id"] for e in evidence_items if e.get("security_flags")]
    redacted_evidence = [e["evidence_id"] for e in evidence_items if e.get("redactions_applied")]

    security_summary = {
        "strict_read_only": True,
        "total_redactions": total_redactions,
        "redacted_evidence_ids": redacted_evidence,
        "prompt_injections_neutralized": total_injections,
        "flagged_evidence_ids": flagged_evidence,
        "status": "protected" if total_injections == 0 else "threats_neutralized",
    }

    summary_msg = (
        f"Iteration {iteration}: autonomously inspected {planned_sources or ['(none remaining)']}. "
        f"Retrieved {len(cycle_ev_ids)} verified read-only evidence record(s). "
        f"Plan: {plan_rationale}"
    )
    if redactions_count or injections_count:
        summary_msg += f" Security gate applied {redactions_count} redaction(s) and neutralized {injections_count} untrusted directive(s)."

    events.append(
        {
            "seq": seq_event,
            "agent_name": "Autonomous Evidence Investigator",
            "phase": "evidence_collection",
            "action": f"Adaptive evidence sweep #{iteration} ({', '.join(planned_sources) if planned_sources else 'complete'})",
            "summary": summary_msg,
            "status": "completed",
            "tool_calls": cycle_tools,
            "evidence_ids": cycle_ev_ids,
            "metadata": {
                "iteration": iteration,
                "planned_sources": planned_sources,
                "redactions_in_cycle": redactions_count,
                "injections_neutralized": injections_count,
            },
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
    )

    return {
        "iteration": iteration,
        "planned_sources": planned_sources,
        "evidence_requests": [],
        "evidence_items": evidence_items,
        "tool_history": tool_history,
        "missing_evidence": missing_evidence,
        "inspected_sources": inspected_sources,
        "security_summary": security_summary,
        "events": events,
        "next_evidence_seq": seq_ev,
        "next_event_seq": seq_event + 1,
    }
