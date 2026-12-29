"""Service layer coordinating database persistence, audit logs, and LangGraph runs."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.agents.graph import run_investigation_workflow
from app.core.config import get_settings
from app.core.logging import logger
from app.db.database import SessionLocal
from app.db.orm import (
    AgentEventRecord,
    ApprovalRecord,
    AuditLogRecord,
    DiagnosisRecord,
    EvidenceRecord,
    IncidentRecord,
)
from app.models.schemas import (
    ApprovalRequest,
    DiagnosisResponse,
    IncidentCreateRequest,
)
from app.services.scenario_loader import load_scenario


def write_audit_log(
    db: Session,
    *,
    incident_id: Optional[str],
    actor: str,
    action: str,
    resource: str,
    mode: str = "read_only",
    details: Optional[Dict[str, Any]] = None,
) -> None:
    db.add(
        AuditLogRecord(
            incident_id=incident_id,
            actor=actor,
            action=action,
            resource=resource,
            mode=mode,
            details=details or {},
        )
    )
    db.commit()


def _generate_incident_id(db: Session) -> str:
    count = len(db.scalars(select(IncidentRecord.incident_id)).all())
    suffix = uuid.uuid4().hex[:4].upper()
    return f"INC-{count + 1:03d}-{suffix}"


def _build_minimal_dataset_from_incident(inc: IncidentRecord) -> Dict[str, Any]:
    """Fallback dataset when a user submits a free-text incident without uploading telemetry."""
    return {
        "scenario_id": f"adhoc_{inc.incident_id.lower()}",
        "name": inc.title,
        "description": inc.description,
        "suggested_category": inc.category,
        "severity": inc.severity,
        "signal": {"title": inc.title, "summary": inc.description},
        "metrics": {"series": []},
        "logs": [
            {
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "service": inc.category if inc.category != "auto_detect" else "platform",
                "level": "WARN",
                "message": inc.description,
            }
        ],
        "missing_sources": ["schemas", "configs", "commits", "data_quality", "auth_audit"],
        "missing_source_reasons": {
            "schemas": "No schema registry snapshot was attached to this ad-hoc incident.",
            "configs": "No configuration history export was attached to this ad-hoc incident.",
            "commits": "No code/SQL commit history was attached to this ad-hoc incident.",
            "data_quality": "No data quality profile was attached to this ad-hoc incident.",
            "auth_audit": "No IAM audit export was attached to this ad-hoc incident.",
        },
        "service_topology": {
            "snapshot_at": datetime.now(timezone.utc).isoformat(),
            "nodes": [{"id": "platform", "label": "Investigated Platform", "type": "service", "tier": "core"}],
            "edges": [],
        },
    }


def create_incident(db: Session, req: IncidentCreateRequest, *, actor: str = "user") -> IncidentRecord:
    settings = get_settings()
    if req.scenario_id and not load_scenario(req.scenario_id):
        raise ValueError(f"Scenario '{req.scenario_id}' not found.")

    incident_id = _generate_incident_id(db)
    inc = IncidentRecord(
        incident_id=incident_id,
        title=req.title.strip(),
        description=req.description.strip(),
        category=req.category,
        severity=req.severity,
        scenario_id=req.scenario_id,
        status="created",
        approval_status="pending",
        reasoning_mode=settings.effective_llm_mode,
        custom_dataset=req.custom_dataset,
    )
    db.add(inc)
    db.commit()
    db.refresh(inc)

    write_audit_log(
        db,
        incident_id=incident_id,
        actor=actor,
        action="incident_created",
        resource=f"incidents/{incident_id}",
        mode="internal_db",
        details={"scenario_id": req.scenario_id, "severity": req.severity, "has_custom_dataset": bool(req.custom_dataset)},
    )
    return inc


def execute_investigation(incident_id: str) -> None:
    """Run the full 6-agent LangGraph investigation and persist live events step-by-step."""
    settings = get_settings()
    db = SessionLocal()
    try:
        inc = db.get(IncidentRecord, incident_id)
        if not inc:
            logger.error("Cannot start investigation: %s not found", incident_id)
            return

        # Clear prior run artifacts if re-investigating
        db.query(AgentEventRecord).filter(AgentEventRecord.incident_id == incident_id).delete()
        db.query(EvidenceRecord).filter(EvidenceRecord.incident_id == incident_id).delete()
        db.query(DiagnosisRecord).filter(DiagnosisRecord.incident_id == incident_id).delete()
        inc.status = "investigating"
        db.commit()

        dataset: Optional[Dict[str, Any]] = None
        if inc.custom_dataset:
            dataset = inc.custom_dataset
        elif inc.scenario_id:
            dataset = load_scenario(inc.scenario_id)
        if not dataset:
            dataset = _build_minimal_dataset_from_incident(inc)

        write_audit_log(
            db,
            incident_id=incident_id,
            actor="langgraph_orchestrator",
            action="investigation_started",
            resource=f"incidents/{incident_id}",
            mode="read_only",
            details={"reasoning_mode": settings.effective_llm_mode, "strict_read_only": True},
        )

        initial_state = {
            "incident_id": incident_id,
            "title": inc.title,
            "description": inc.description,
            "category": inc.category,
            "severity": inc.severity,
            "dataset": dataset,
            "reasoning_mode": settings.effective_llm_mode,
            "iteration": 0,
            "max_iterations": settings.max_investigation_loops,
            "inspected_sources": [],
            "planned_sources": [],
            "evidence_requests": [],
            "needs_more_evidence": False,
            "next_evidence_seq": 1,
            "next_event_seq": 1,
            "evidence_items": [],
            "tool_history": [],
            "missing_evidence": [],
            "hypotheses": [],
            "timeline": [],
            "events": [],
        }

        def persist_event(ev: Dict[str, Any], _state: Dict[str, Any]) -> None:
            ts = ev.get("timestamp")
            try:
                parsed_ts = datetime.fromisoformat(ts.replace("Z", "+00:00")) if isinstance(ts, str) else datetime.now(timezone.utc)
            except Exception:
                parsed_ts = datetime.now(timezone.utc)

            db.add(
                AgentEventRecord(
                    incident_id=incident_id,
                    seq=int(ev.get("seq", 1)),
                    agent_name=str(ev.get("agent_name", "agent")),
                    phase=str(ev.get("phase", "execution")),
                    action=str(ev.get("action", "")),
                    summary=str(ev.get("summary", "")),
                    status=str(ev.get("status", "completed")),
                    tool_calls=ev.get("tool_calls", []),
                    evidence_ids=ev.get("evidence_ids", []),
                    metadata_json=ev.get("metadata", {}),
                    timestamp=parsed_ts,
                )
            )
            db.commit()

        final_state = run_investigation_workflow(initial_state, on_node_complete=persist_event)

        # Persist retrieved evidence records
        for e in final_state.get("evidence_items", []):
            db.add(
                EvidenceRecord(
                    incident_id=incident_id,
                    evidence_id=e["evidence_id"],
                    source_type=e["source_type"],
                    source_system=e["source_system"],
                    title=e["title"],
                    timestamp=e.get("timestamp", ""),
                    reliability_score=float(e.get("reliability_score", 0.85)),
                    summary=e["summary"],
                    raw_excerpt=e.get("raw_excerpt", {}),
                    security_flags=e.get("security_flags", []),
                    redactions_applied=e.get("redactions_applied", []),
                    collected_by_tool=e.get("collected_by_tool", "read_only_adapter"),
                )
            )

        # Persist diagnosis
        final_status = final_state.get("status", "diagnosed")
        inc.status = final_status
        inc.incident_type = final_state.get("incident_type", "unknown")
        inc.is_false_positive = bool(final_state.get("is_false_positive", False))
        inc.confidence = float(final_state.get("confidence", 0.5))
        inc.reasoning_mode = final_state.get("reasoning_mode", settings.effective_llm_mode)
        inc.severity = final_state.get("severity", inc.severity)

        winner_id = final_state.get("winning_hypothesis_id")
        winner = next(
            (h for h in final_state.get("hypotheses", []) if h["hypothesis_id"] == winner_id),
            None,
        )
        supporting_ids = winner["supporting_evidence_ids"] if winner else [
            e["evidence_id"] for e in final_state.get("evidence_items", [])[:6]
        ]

        diag = DiagnosisRecord(
            incident_id=incident_id,
            status=final_status,
            incident_type=inc.incident_type,
            domain=final_state.get("signal_analysis", {}).get("domain", "data_platform"),
            severity=inc.severity,
            is_false_positive=inc.is_false_positive,
            root_cause=final_state.get("root_cause", ""),
            confidence=inc.confidence,
            confidence_breakdown=final_state.get("confidence_breakdown", {}),
            signal_analysis=final_state.get("signal_analysis", {}),
            evidence_ids=supporting_ids,
            contradictory_evidence=final_state.get("contradictory_evidence", []),
            missing_evidence=final_state.get("missing_evidence", []),
            timeline=final_state.get("timeline", []),
            hypotheses=final_state.get("hypotheses", []),
            causal_graph=final_state.get("causal_graph", {"nodes": [], "edges": [], "summary": {}}),
            provenance_graph=final_state.get("provenance_graph", {"nodes": [], "edges": [], "summary": {}}),
            affected_components=final_state.get("affected_components", []),
            remediation=final_state.get("remediation", {}),
            tool_history=final_state.get("tool_history", []),
            security_summary=final_state.get("security_summary", {}),
            validation_notes=final_state.get("validation_notes", []),
            reasoning_mode=inc.reasoning_mode,
        )
        db.add(diag)
        db.commit()

        write_audit_log(
            db,
            incident_id=incident_id,
            actor="langgraph_orchestrator",
            action="investigation_completed",
            resource=f"incidents/{incident_id}/diagnosis",
            mode="read_only",
            details={
                "status": final_status,
                "incident_type": inc.incident_type,
                "confidence": inc.confidence,
                "tool_calls": len(final_state.get("tool_history", [])),
                "evidence_count": len(final_state.get("evidence_items", [])),
            },
        )
    except Exception as exc:
        logger.exception("Investigation failed for %s: %s", incident_id, exc)
        inc = db.get(IncidentRecord, incident_id)
        if inc:
            inc.status = "error"
            db.commit()
    finally:
        db.close()


def serialize_diagnosis(db: Session, incident_id: str) -> Optional[DiagnosisResponse]:
    inc = db.get(IncidentRecord, incident_id)
    if not inc or not inc.diagnosis:
        return None
    d = inc.diagnosis
    return DiagnosisResponse(
        incident_id=inc.incident_id,
        status=d.status,
        incident_type=d.incident_type,
        domain=d.domain,
        severity=d.severity,
        is_false_positive=d.is_false_positive,
        root_cause=d.root_cause,
        confidence=d.confidence,
        confidence_breakdown=d.confidence_breakdown,
        signal_analysis=d.signal_analysis,
        evidence_ids=d.evidence_ids,
        contradictory_evidence=d.contradictory_evidence,
        missing_evidence=d.missing_evidence,
        timeline=d.timeline,
        hypotheses=d.hypotheses,
        causal_graph=d.causal_graph,
        provenance_graph=d.provenance_graph,
        affected_components=d.affected_components,
        remediation=d.remediation,
        tool_history=d.tool_history,
        security_summary=d.security_summary,
        validation_notes=d.validation_notes,
        approval_status=inc.approval_status,
        reasoning_mode=d.reasoning_mode,
        updated_at=d.updated_at,
    )


def submit_approval(db: Session, incident_id: str, req: ApprovalRequest) -> ApprovalRecord:
    """Record human approval decision ONLY. Never executes remediation."""
    inc = db.get(IncidentRecord, incident_id)
    if not inc:
        raise ValueError(f"Incident '{incident_id}' not found.")

    rec = ApprovalRecord(
        incident_id=incident_id,
        decision=req.decision,
        reviewer=req.reviewer.strip(),
        comments=req.comments.strip(),
        recorded_only=True,
    )
    inc.approval_status = req.decision
    db.add(rec)
    db.commit()
    db.refresh(rec)

    write_audit_log(
        db,
        incident_id=incident_id,
        actor=req.reviewer.strip(),
        action=f"approval_{req.decision}",
        resource=f"incidents/{incident_id}/approval",
        mode="human_gate_only",
        details={"decision": req.decision, "recorded_only": True, "comments": req.comments.strip()[:200]},
    )
    return rec


def list_incidents(db: Session, limit: int = 50) -> List[IncidentRecord]:
    return list(
        db.scalars(select(IncidentRecord).order_by(desc(IncidentRecord.created_at)).limit(limit)).all()
    )
