"""Shared structured LangGraph state for CausalX AI investigations."""

from __future__ import annotations

from typing import Any, Callable, Dict, List, Optional, TypedDict


class InvestigationState(TypedDict, total=False):
    incident_id: str
    title: str
    description: str
    category: str
    severity: str
    dataset: Dict[str, Any]
    reasoning_mode: str

    # Loop & planning control
    iteration: int
    max_iterations: int
    inspected_sources: List[str]
    planned_sources: List[str]
    evidence_requests: List[str]
    needs_more_evidence: bool
    next_evidence_seq: int
    next_event_seq: int

    # Agent outputs
    signal_analysis: Dict[str, Any]
    evidence_items: List[Dict[str, Any]]
    tool_history: List[Dict[str, Any]]
    missing_evidence: List[Dict[str, Any]]
    hypotheses: List[Dict[str, Any]]
    winning_hypothesis_id: Optional[str]
    timeline: List[Dict[str, Any]]
    causal_graph: Dict[str, Any]
    provenance_graph: Dict[str, Any]
    affected_components: List[str]
    root_origin_component: Optional[str]
    contradictory_evidence: List[Dict[str, Any]]
    validation_notes: List[str]
    confidence: float
    confidence_breakdown: Dict[str, Any]
    root_cause: str
    incident_type: str
    is_false_positive: bool
    status: str
    remediation: Dict[str, Any]
    security_summary: Dict[str, Any]
    events: List[Dict[str, Any]]


EventCallback = Callable[[Dict[str, Any]], None]
