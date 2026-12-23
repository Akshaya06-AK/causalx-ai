"""LangGraph multi-agent orchestration graph for CausalX AI.

Uses shared structured state, conditional edges, and an iterative
evidence-gathering loop between Hypothesis Generation (Agent 3) and
Autonomous Evidence Investigator (Agent 2).
"""

from __future__ import annotations

from typing import Any, Dict, Literal

from langgraph.graph import END, START, StateGraph

from app.agents.causal_reasoning import run_causal_reasoning
from app.agents.diagnosis_validator import run_diagnosis_validator
from app.agents.evidence_investigator import run_evidence_investigator
from app.agents.hypothesis_engine import run_hypothesis_engine
from app.agents.remediation_advisor import run_remediation_advisor
from app.agents.signal_intelligence import run_signal_intelligence
from app.agents.state import InvestigationState


def _should_continue_investigating(
    state: InvestigationState,
) -> Literal["evidence_investigator", "causal_reasoning"]:
    """Conditional LangGraph edge deciding whether to gather more evidence."""
    if (
        state.get("needs_more_evidence", False)
        and state.get("iteration", 0) < state.get("max_iterations", 3)
        and len(state.get("evidence_requests", [])) > 0
    ):
        return "evidence_investigator"
    return "causal_reasoning"


def build_investigation_graph():
    """Compile the 6-agent LangGraph StateGraph."""
    builder = StateGraph(InvestigationState)

    builder.add_node("signal_intelligence", run_signal_intelligence)
    builder.add_node("evidence_investigator", run_evidence_investigator)
    builder.add_node("hypothesis_engine", run_hypothesis_engine)
    builder.add_node("causal_reasoning", run_causal_reasoning)
    builder.add_node("diagnosis_validator", run_diagnosis_validator)
    builder.add_node("remediation_advisor", run_remediation_advisor)

    builder.add_edge(START, "signal_intelligence")
    builder.add_edge("signal_intelligence", "evidence_investigator")
    builder.add_edge("evidence_investigator", "hypothesis_engine")

    builder.add_conditional_edges(
        "hypothesis_engine",
        _should_continue_investigating,
        {
            "evidence_investigator": "evidence_investigator",
            "causal_reasoning": "causal_reasoning",
        },
    )

    builder.add_edge("causal_reasoning", "diagnosis_validator")
    builder.add_edge("diagnosis_validator", "remediation_advisor")
    builder.add_edge("remediation_advisor", END)

    return builder.compile()


def run_investigation_workflow(
    initial_state: InvestigationState,
    on_node_complete=None,
) -> Dict[str, Any]:
    """Run the compiled LangGraph workflow and stream real node events."""
    graph = build_investigation_graph()
    last_event_count = 0
    final_state: Dict[str, Any] = dict(initial_state)

    for step_state in graph.stream(initial_state, stream_mode="values"):
        final_state = dict(step_state)
        if on_node_complete is not None:
            events = final_state.get("events", [])
            if len(events) > last_event_count:
                for ev in events[last_event_count:]:
                    on_node_complete(ev, final_state)
                last_event_count = len(events)

    return final_state
