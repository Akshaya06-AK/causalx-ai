"""REST API routes for CausalX AI."""

from __future__ import annotations

import json
from typing import Any, Dict, List

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    File,
    HTTPException,
    Response,
    UploadFile,
    status,
)
from sqlalchemy import asc, desc, select
from sqlalchemy.orm import Session

from app.core.auth import require_auth, require_write_access
from app.core.config import get_settings
from app.core.security import validate_identifier
from app.db.database import get_db
from app.db.orm import (
    AgentEventRecord,
    ApprovalRecord,
    AuditLogRecord,
    EvidenceRecord,
    IncidentRecord,
    UserRecord,
)
from app.models.schemas import (
    AgentEventOut,
    ApprovalRecordOut,
    ApprovalRequest,
    AuditLogOut,
    DiagnosisResponse,
    EvidenceItem,
    GraphPayload,
    HealthResponse,
    Hypothesis,
    IncidentCreateRequest,
    IncidentSummary,
    RemediationProposal,
    ScenarioSummary,
    TimelineEvent,
)
from app.services.investigation_service import (
    create_incident,
    execute_investigation,
    list_incidents,
    serialize_diagnosis,
    submit_approval,
    write_audit_log,
)
from app.services.report_service import build_json_report, build_pdf_report
from app.services.scenario_loader import list_scenarios, load_scenario, save_custom_scenario

public_router = APIRouter(prefix="/api", tags=["CausalX AI Health"])
router = APIRouter(
    prefix="/api",
    tags=["CausalX AI"],
    dependencies=[Depends(require_auth)],
)


def _get_incident_or_404(db: Session, incident_id: str) -> IncidentRecord:
    try:
        safe_id = validate_identifier(incident_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid incident identifier format.")
    inc = db.get(IncidentRecord, safe_id)
    if not inc:
        raise HTTPException(status_code=404, detail=f"Incident '{safe_id}' not found.")
    return inc


@public_router.get("/health", response_model=HealthResponse, summary="Health & safety mode check")
def health_check() -> HealthResponse:
    settings = get_settings()
    return HealthResponse(
        status="ok",
        app=settings.app_name,
        version=settings.app_version,
        reasoning_mode=settings.effective_llm_mode,
        strict_read_only=settings.strict_read_only,
        redact_sensitive_data=settings.redact_sensitive_data,
        scenarios_loaded=len(list_scenarios()),
    )


@router.get("/scenarios", response_model=List[ScenarioSummary], summary="List configurable incident scenarios")
def get_scenarios() -> List[ScenarioSummary]:
    return list_scenarios()


@router.get("/scenarios/{scenario_id}", summary="Inspect scenario telemetry metadata")
def get_scenario_detail(scenario_id: str) -> Dict[str, Any]:
    try:
        data = load_scenario(scenario_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid scenario identifier.")
    if not data:
        raise HTTPException(status_code=404, detail="Scenario not found.")
    return data


@router.post("/scenarios/upload", response_model=ScenarioSummary, status_code=201, summary="Upload a new incident evidence dataset JSON")
async def upload_scenario(
    file: UploadFile = File(...),
    _user: UserRecord = Depends(require_write_access),
) -> ScenarioSummary:
    if not file.filename or not file.filename.lower().endswith(".json"):
        raise HTTPException(status_code=400, detail="Only .json evidence datasets are accepted.")
    raw = await file.read()
    if len(raw) > 5 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Uploaded dataset exceeds 5MB limit.")
    try:
        payload = json.loads(raw.decode("utf-8"))
    except Exception:
        raise HTTPException(status_code=400, detail="Uploaded file is not valid UTF-8 JSON.")
    if not isinstance(payload, dict) or not payload.get("scenario_id"):
        raise HTTPException(status_code=422, detail="JSON dataset must include a 'scenario_id' string field.")
    try:
        return save_custom_scenario(payload)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))


@router.post("/incidents", response_model=IncidentSummary, status_code=status.HTTP_201_CREATED, summary="Create a new incident record")
def create_incident_endpoint(
    req: IncidentCreateRequest,
    db: Session = Depends(get_db),
    current_user: UserRecord = Depends(require_write_access),
) -> IncidentSummary:
    try:
        inc = create_incident(db, req, actor=current_user.email)
        return IncidentSummary.model_validate(inc, from_attributes=True)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.get("/incidents", response_model=List[IncidentSummary], summary="List recent investigations")
def list_incidents_endpoint(limit: int = 50, db: Session = Depends(get_db)) -> List[IncidentSummary]:
    rows = list_incidents(db, limit=min(max(limit, 1), 200))
    return [IncidentSummary.model_validate(r, from_attributes=True) for r in rows]


@router.get("/incidents/{incident_id}", response_model=IncidentSummary, summary="Get incident status and summary")
def get_incident_endpoint(incident_id: str, db: Session = Depends(get_db)) -> IncidentSummary:
    inc = _get_incident_or_404(db, incident_id)
    return IncidentSummary.model_validate(inc, from_attributes=True)


@router.post("/incidents/{incident_id}/investigate", summary="Start autonomous multi-agent investigation")
def start_investigation_endpoint(
    incident_id: str,
    background_tasks: BackgroundTasks,
    sync: bool = False,
    db: Session = Depends(get_db),
    _user: UserRecord = Depends(require_write_access),
) -> Dict[str, Any]:
    inc = _get_incident_or_404(db, incident_id)
    if sync:
        execute_investigation(inc.incident_id)
        db.refresh(inc)
        return {
            "incident_id": inc.incident_id,
            "status": inc.status,
            "mode": "sync",
            "message": "Investigation completed.",
        }
    inc.status = "queued"
    db.commit()
    background_tasks.add_task(execute_investigation, inc.incident_id)
    return {
        "incident_id": inc.incident_id,
        "status": "queued",
        "mode": "async",
        "message": "Autonomous multi-agent investigation queued.",
    }


@router.get("/incidents/{incident_id}/events", response_model=List[AgentEventOut], summary="Retrieve live agent execution events")
def get_events_endpoint(incident_id: str, db: Session = Depends(get_db)) -> List[AgentEventOut]:
    _get_incident_or_404(db, incident_id)
    rows = db.scalars(
        select(AgentEventRecord)
        .where(AgentEventRecord.incident_id == incident_id)
        .order_by(asc(AgentEventRecord.seq), asc(AgentEventRecord.id))
    ).all()
    return [
        AgentEventOut(
            id=r.id,
            seq=r.seq,
            agent_name=r.agent_name,
            phase=r.phase,
            action=r.action,
            summary=r.summary,
            status=r.status,
            tool_calls=r.tool_calls or [],
            evidence_ids=r.evidence_ids or [],
            metadata=r.metadata_json or {},
            timestamp=r.timestamp,
        )
        for r in rows
    ]


@router.get("/incidents/{incident_id}/evidence", response_model=List[EvidenceItem], summary="Retrieve sanitized read-only evidence")
def get_evidence_endpoint(incident_id: str, db: Session = Depends(get_db)) -> List[EvidenceItem]:
    _get_incident_or_404(db, incident_id)
    rows = db.scalars(
        select(EvidenceRecord)
        .where(EvidenceRecord.incident_id == incident_id)
        .order_by(asc(EvidenceRecord.evidence_id))
    ).all()
    return [EvidenceItem.model_validate(r, from_attributes=True) for r in rows]


@router.get("/incidents/{incident_id}/hypotheses", response_model=List[Hypothesis], summary="Retrieve competing hypotheses")
def get_hypotheses_endpoint(incident_id: str, db: Session = Depends(get_db)) -> List[Hypothesis]:
    diag = serialize_diagnosis(db, incident_id)
    if not diag:
        _get_incident_or_404(db, incident_id)
        return []
    return diag.hypotheses


@router.get("/incidents/{incident_id}/timeline", response_model=List[TimelineEvent], summary="Retrieve reconstructed incident timeline")
def get_timeline_endpoint(incident_id: str, db: Session = Depends(get_db)) -> List[TimelineEvent]:
    diag = serialize_diagnosis(db, incident_id)
    if not diag:
        _get_incident_or_404(db, incident_id)
        return []
    return diag.timeline


@router.get("/incidents/{incident_id}/causal-graph", response_model=GraphPayload, summary="Retrieve causal dependency graph")
def get_causal_graph_endpoint(incident_id: str, db: Session = Depends(get_db)) -> GraphPayload:
    diag = serialize_diagnosis(db, incident_id)
    if not diag:
        _get_incident_or_404(db, incident_id)
        return GraphPayload()
    return diag.causal_graph


@router.get("/incidents/{incident_id}/provenance-graph", response_model=GraphPayload, summary="Retrieve evidence provenance graph")
def get_provenance_graph_endpoint(incident_id: str, db: Session = Depends(get_db)) -> GraphPayload:
    diag = serialize_diagnosis(db, incident_id)
    if not diag:
        _get_incident_or_404(db, incident_id)
        return GraphPayload()
    return diag.provenance_graph


@router.get("/incidents/{incident_id}/diagnosis", response_model=DiagnosisResponse, summary="Retrieve complete evidence-backed diagnosis")
def get_diagnosis_endpoint(incident_id: str, db: Session = Depends(get_db)) -> DiagnosisResponse:
    _get_incident_or_404(db, incident_id)
    diag = serialize_diagnosis(db, incident_id)
    if not diag:
        raise HTTPException(status_code=404, detail="Diagnosis is not ready yet for this incident.")
    return diag


@router.get("/incidents/{incident_id}/remediation", response_model=RemediationProposal, summary="Retrieve remediation approval package")
def get_remediation_endpoint(incident_id: str, db: Session = Depends(get_db)) -> RemediationProposal:
    _get_incident_or_404(db, incident_id)
    diag = serialize_diagnosis(db, incident_id)
    if not diag:
        raise HTTPException(status_code=404, detail="Remediation proposal not generated yet.")
    return diag.remediation


@router.post("/incidents/{incident_id}/approval", response_model=ApprovalRecordOut, summary="Record human approval decision (never executes changes)")
def submit_approval_endpoint(
    incident_id: str,
    req: ApprovalRequest,
    db: Session = Depends(get_db),
    _user: UserRecord = Depends(require_write_access),
) -> ApprovalRecordOut:
    _get_incident_or_404(db, incident_id)
    rec = submit_approval(db, incident_id, req)
    return ApprovalRecordOut.model_validate(rec, from_attributes=True)


@router.get("/incidents/{incident_id}/approvals", response_model=List[ApprovalRecordOut], summary="Get approval decision history")
def get_approvals_endpoint(incident_id: str, db: Session = Depends(get_db)) -> List[ApprovalRecordOut]:
    _get_incident_or_404(db, incident_id)
    rows = db.scalars(
        select(ApprovalRecord)
        .where(ApprovalRecord.incident_id == incident_id)
        .order_by(desc(ApprovalRecord.created_at))
    ).all()
    return [ApprovalRecordOut.model_validate(r, from_attributes=True) for r in rows]


@router.get("/incidents/{incident_id}/reports/json", summary="Download structured JSON forensics report")
def download_json_report(
    incident_id: str,
    db: Session = Depends(get_db),
    current_user: UserRecord = Depends(require_auth),
) -> Response:
    inc = _get_incident_or_404(db, incident_id)
    diag = serialize_diagnosis(db, incident_id)
    if not diag:
        raise HTTPException(status_code=404, detail="Diagnosis required before generating report.")
    payload = build_json_report(diag, inc.title, inc.description)
    write_audit_log(
        db,
        incident_id=incident_id,
        actor=current_user.email,
        action="report_downloaded_json",
        resource=f"incidents/{incident_id}/reports/json",
        mode="read_only",
    )
    return Response(
        content=json.dumps(payload, indent=2),
        media_type="application/json",
        headers={"Content-Disposition": f'attachment; filename="causalx-{incident_id}.json"'},
    )


@router.get("/incidents/{incident_id}/reports/pdf", summary="Download formatted PDF forensics report")
def download_pdf_report(
    incident_id: str,
    db: Session = Depends(get_db),
    current_user: UserRecord = Depends(require_auth),
) -> Response:
    inc = _get_incident_or_404(db, incident_id)
    diag = serialize_diagnosis(db, incident_id)
    if not diag:
        raise HTTPException(status_code=404, detail="Diagnosis required before generating report.")
    pdf_bytes = build_pdf_report(diag, inc.title, inc.description)
    write_audit_log(
        db,
        incident_id=incident_id,
        actor=current_user.email,
        action="report_downloaded_pdf",
        resource=f"incidents/{incident_id}/reports/pdf",
        mode="read_only",
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="causalx-{incident_id}.pdf"'},
    )


@router.get("/audit-logs", response_model=List[AuditLogOut], summary="Inspect immutable internal audit log")
def get_audit_logs(limit: int = 100, db: Session = Depends(get_db)) -> List[AuditLogOut]:
    rows = db.scalars(
        select(AuditLogRecord).order_by(desc(AuditLogRecord.timestamp)).limit(min(max(limit, 1), 300))
    ).all()
    return [AuditLogOut.model_validate(r, from_attributes=True) for r in rows]
