"""Pydantic schemas for CausalX AI APIs, agent state, and reports."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field


SeverityLevel = Literal["low", "medium", "high", "critical"]
ApprovalDecision = Literal["approved", "rejected", "more_investigation"]
HypothesisStatus = Literal["supported", "weak_alternative", "unresolved", "rejected"]
EvidenceRelevanceType = Literal["direct_support", "indirect_support", "direct_contradiction", "irrelevant"]


class EvidenceRelevanceItem(BaseModel):
    evidence_id: str
    source_type: str
    classification: EvidenceRelevanceType
    reason: str


class EvidenceItem(BaseModel):
    evidence_id: str
    source_type: str
    source_system: str
    title: str
    timestamp: str
    reliability_score: float = Field(ge=0.0, le=1.0, default=0.85)
    summary: str
    raw_excerpt: Dict[str, Any] = Field(default_factory=dict)
    security_flags: List[str] = Field(default_factory=list)
    redactions_applied: List[str] = Field(default_factory=list)
    collected_by_tool: str = "read_only_adapter"


class ToolCallRecord(BaseModel):
    call_id: str
    agent_name: str
    tool_name: str
    mode: Literal["read_only"] = "read_only"
    source_system: str
    parameters: Dict[str, Any] = Field(default_factory=dict)
    status: Literal["success", "missing", "error"] = "success"
    records_returned: int = 0
    evidence_ids: List[str] = Field(default_factory=list)
    rationale: str = ""
    duration_ms: float = 0.0
    timestamp: str


class MissingEvidenceItem(BaseModel):
    source_type: str
    reason: str
    impact_on_diagnosis: str
    recommended_collection_step: str


class Hypothesis(BaseModel):
    hypothesis_id: str
    category: str
    title: str
    statement: str
    plausibility_rationale: str
    priority_rank: int
    status: HypothesisStatus = "unresolved"
    score: float = Field(ge=0.0, le=1.0, default=0.0)
    supporting_evidence_ids: List[str] = Field(default_factory=list)
    direct_supporting_evidence_ids: List[str] = Field(default_factory=list)
    indirect_evidence_ids: List[str] = Field(default_factory=list)
    irrelevant_evidence_ids: List[str] = Field(default_factory=list)
    contradicting_evidence_ids: List[str] = Field(default_factory=list)
    missing_evidence_needed: List[str] = Field(default_factory=list)
    unavailable_evidence_sources: List[str] = Field(default_factory=list)
    evidence_relevance: List[EvidenceRelevanceItem] = Field(default_factory=list)
    verdict_rationale: str = ""
    strength_vs_winner: Optional[str] = None
    elimination_reason: Optional[str] = None
    causal_signals: List[str] = Field(default_factory=list)


class TimelineEvent(BaseModel):
    event_id: str
    timestamp: str
    component: str
    event_type: str  # change | no_op | anomaly | error | propagation | alert | recovery
    title: str
    description: str
    evidence_ids: List[str] = Field(default_factory=list)
    is_origin_candidate: bool = False
    causal_role: str = "observation"  # root_trigger | intermediate_effect | downstream_impact | alert_symptom | irrelevant_change | correlated_change | baseline_noise


class GraphNode(BaseModel):
    id: str
    label: str
    node_type: str
    status: str = "normal"  # origin | affected | degraded | healthy | evidence | claim | hypothesis
    metadata: Dict[str, Any] = Field(default_factory=dict)


class GraphEdge(BaseModel):
    id: str
    source: str
    target: str
    label: str
    edge_type: str = "depends_on"  # depends_on | propagates_to | correlated_with | supports | contradicts | verifies
    proven: bool = True
    evidence_ids: List[str] = Field(default_factory=list)
    weight: float = 1.0


class GraphPayload(BaseModel):
    nodes: List[GraphNode] = Field(default_factory=list)
    edges: List[GraphEdge] = Field(default_factory=list)
    summary: Dict[str, Any] = Field(default_factory=dict)


class ConfidenceBreakdown(BaseModel):
    overall_confidence: float = Field(ge=0.0, le=1.0)
    winning_hypothesis_score: float = Field(ge=0.0, le=1.0, default=0.0)
    evidence_quality: float = Field(ge=0.0, le=1.0)
    consistency_score: float = Field(ge=0.0, le=1.0)
    source_reliability: float = Field(ge=0.0, le=1.0)
    coverage_score: float = Field(ge=0.0, le=1.0)
    contradiction_penalty: float = Field(ge=0.0, le=1.0)
    missing_evidence_penalty: float = Field(ge=0.0, le=1.0)
    uncertainty_level: Literal["low", "moderate", "high"] = "moderate"
    formula_summary: str = ""
    score_vs_confidence_note: str = ""
    calibration_notes: List[str] = Field(default_factory=list)


class SignalAnalysis(BaseModel):
    is_genuine_incident: bool
    anomaly_detected: bool
    classification: str
    domain: str
    severity: SeverityLevel
    max_z_score: float = 0.0
    max_iqr_outlier_ratio: float = 0.0
    pct_change_summary: Dict[str, float] = Field(default_factory=dict)
    metric_summaries: List[Dict[str, Any]] = Field(default_factory=list)
    detection_evidence: List[str] = Field(default_factory=list)
    false_positive_indicators: List[str] = Field(default_factory=list)
    rationale: str = ""


class RemediationProposal(BaseModel):
    recommendation: str
    summary: str
    proposed_steps: List[Dict[str, Any]] = Field(default_factory=list)
    expected_impact: str
    risks: List[str] = Field(default_factory=list)
    validation_steps: List[str] = Field(default_factory=list)
    rollback_plan: List[str] = Field(default_factory=list)
    requires_human_approval: bool = True
    auto_executed: bool = False
    approval_package_id: str = ""


class AgentEventOut(BaseModel):
    id: Optional[int] = None
    seq: int
    agent_name: str
    phase: str
    action: str
    summary: str
    status: str
    tool_calls: List[Dict[str, Any]] = Field(default_factory=list)
    evidence_ids: List[str] = Field(default_factory=list)
    metadata: Dict[str, Any] = Field(default_factory=dict)
    timestamp: datetime


class ScenarioSummary(BaseModel):
    scenario_id: str
    name: str
    description: str
    suggested_category: str
    severity: SeverityLevel
    signal_title: str
    available_sources: List[str]
    missing_sources: List[str] = Field(default_factory=list)
    components_count: int = 0
    is_custom: bool = False


class IncidentCreateRequest(BaseModel):
    title: str = Field(min_length=3, max_length=255)
    description: str = Field(min_length=5, max_length=4000)
    category: str = Field(default="auto_detect", max_length=64)
    severity: SeverityLevel = "high"
    scenario_id: Optional[str] = None
    custom_dataset: Optional[Dict[str, Any]] = None


class IncidentSummary(BaseModel):
    incident_id: str
    title: str
    description: str
    category: str
    severity: str
    scenario_id: Optional[str] = None
    status: str
    incident_type: Optional[str] = None
    is_false_positive: bool = False
    confidence: Optional[float] = None
    approval_status: str
    reasoning_mode: str
    created_at: datetime
    updated_at: datetime


class ApprovalRequest(BaseModel):
    decision: ApprovalDecision
    reviewer: str = Field(min_length=2, max_length=128)
    comments: str = Field(default="", max_length=2000)


class ApprovalRecordOut(BaseModel):
    id: int
    incident_id: str
    decision: str
    reviewer: str
    comments: str
    recorded_only: bool = True
    created_at: datetime


class DiagnosisResponse(BaseModel):
    incident_id: str
    status: str
    incident_type: str
    domain: str
    severity: str
    is_false_positive: bool
    root_cause: str
    confidence: float
    confidence_breakdown: ConfidenceBreakdown
    signal_analysis: SignalAnalysis
    evidence_ids: List[str]
    contradictory_evidence: List[Dict[str, Any]]
    missing_evidence: List[MissingEvidenceItem]
    timeline: List[TimelineEvent]
    hypotheses: List[Hypothesis]
    causal_graph: GraphPayload
    provenance_graph: GraphPayload
    affected_components: List[str]
    remediation: RemediationProposal
    tool_history: List[ToolCallRecord]
    security_summary: Dict[str, Any]
    validation_notes: List[str]
    approval_status: str
    reasoning_mode: str
    updated_at: datetime


class AuditLogOut(BaseModel):
    id: int
    incident_id: Optional[str]
    actor: str
    action: str
    resource: str
    mode: str
    details: Dict[str, Any]
    timestamp: datetime


class HealthResponse(BaseModel):
    status: str
    app: str
    version: str
    reasoning_mode: str
    strict_read_only: bool
    redact_sensitive_data: bool
    scenarios_loaded: int


UserRole = Literal["admin", "reviewer", "demo"]
AssignableRole = Literal["admin", "reviewer"]


class UserOut(BaseModel):
    """Public-safe user representation. Never exposes password or password_hash."""

    id: int
    name: str
    email: str
    role: UserRole
    job_title: str = "Incident Reviewer"
    is_active: bool
    must_change_password: bool = False
    last_login_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime


class LoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=1, max_length=256)


class AuthSessionResponse(BaseModel):
    user: UserOut
    csrf_token: str
    expires_at: datetime


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=256)
    new_password: str = Field(min_length=10, max_length=256)


class AdminCreateUserRequest(BaseModel):
    name: str = Field(min_length=2, max_length=128)
    email: str = Field(min_length=3, max_length=255)
    role: AssignableRole = "reviewer"
    job_title: str = Field(default="Incident Reviewer", max_length=128)
    temporary_password: str = Field(min_length=10, max_length=256)


class AdminUpdateUserRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=128)
    role: Optional[AssignableRole] = None
    job_title: Optional[str] = Field(default=None, max_length=128)
    is_active: Optional[bool] = None


class AdminResetPasswordRequest(BaseModel):
    temporary_password: str = Field(min_length=10, max_length=256)
