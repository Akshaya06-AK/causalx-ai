"""Agent 5: Diagnosis Validation Agent.

Verifies every root-cause claim against actual retrieved evidence IDs, surfaces
contradictory findings, rejects unsupported certainty, runs the mathematical
Confidence & Uncertainty Engine, and produces a grounded root-cause explanation.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List

from app.agents.state import InvestigationState
from app.models.schemas import Hypothesis, MissingEvidenceItem
from app.services.confidence_engine import compute_calibrated_confidence
from app.tools.llm_adapter import get_llm_adapter


def _compose_root_cause_text(
    winner: Dict[str, Any],
    ev_by_id: Dict[str, Dict[str, Any]],
    origin: str | None,
    missing_evidence: List[Dict[str, Any]],
) -> str:
    cat = winner["category"]
    sup_ids = winner.get("supporting_evidence_ids", [])
    refs = ", ".join(sup_ids[:4]) if sup_ids else "none"

    # Extract concrete artifact details strictly from retrieved evidence
    detail_snippets: List[str] = []
    for eid in sup_ids[:4]:
        ev = ev_by_id.get(eid)
        if not ev:
            continue
        if ev.get("source_type") in {"schemas", "configs", "commits", "auth_audit", "data_quality"}:
            detail_snippets.append(f"{eid}: {ev['summary']}")
        elif len(detail_snippets) < 2:
            detail_snippets.append(f"{eid}: {ev['summary']}")

    artifact_text = " ".join(detail_snippets[:2])
    origin_clause = f" originating at '{origin}'" if origin else ""

    if cat == "schema_incompatibility":
        base = (
            f"Upstream schema incompatibility{origin_clause} broke contract assumptions for downstream "
            f"data processing (evidence: {refs}). {artifact_text}"
        )
    elif cat == "api_rate_limiting":
        base = (
            f"API rate limiting / quota exhaustion{origin_clause} triggered HTTP 429 throttling, retries, "
            f"and ingestion backlog delays (evidence: {refs}). {artifact_text}"
        )
    elif cat == "auth_permission_failure":
        base = (
            f"Authentication or IAM permission failure{origin_clause} denied required service access, "
            f"halting pipeline operations (evidence: {refs}). {artifact_text}"
        )
    elif cat == "infra_config_change":
        base = (
            f"Infrastructure configuration change{origin_clause} introduced resource/timeout misconfiguration "
            f"causing runtime degradation (evidence: {refs}). {artifact_text}"
        )
    elif cat == "sql_transformation_error":
        base = (
            f"SQL/transformation logic defect{origin_clause} silently altered analytical output integrity "
            f"while job execution appeared healthy (evidence: {refs}). {artifact_text}"
        )
    elif cat == "source_data_corruption":
        base = (
            f"Unexpected upstream source-data corruption{origin_clause} injected malformed or out-of-range "
            f"records into downstream pipelines (evidence: {refs}). {artifact_text}"
        )
    elif cat == "false_positive_alert":
        base = (
            f"Investigation concludes this alert is likely a false positive with no active production incident. "
            f"Baseline telemetry remained within normal bounds (evidence: {refs}). {artifact_text}"
        )
    else:
        base = f"Probable cause: {winner['statement']} (evidence: {refs}). {artifact_text}"

    if missing_evidence:
        missing_names = ", ".join(m["source_type"] for m in missing_evidence)
        base += f" Note: Evidence source(s) [{missing_names}] were unavailable and reduce certainty."
    return base.strip()


def run_diagnosis_validator(state: InvestigationState) -> Dict[str, Any]:
    """Execute Agent 5: Evidence verification, contradiction check, and calibrated confidence."""
    evidence_items = state.get("evidence_items", [])
    ev_by_id = {e["evidence_id"]: e for e in evidence_items}
    hypotheses = state.get("hypotheses", [])
    winner_id = state.get("winning_hypothesis_id")
    missing_evidence = state.get("missing_evidence", [])
    inspected = state.get("inspected_sources", [])
    origin = state.get("root_origin_component")
    events = list(state.get("events", []))
    seq_event = state.get("next_event_seq", 1)

    winner = next((h for h in hypotheses if h["hypothesis_id"] == winner_id), hypotheses[0])
    validation_notes: List[str] = []
    contradictory_evidence: List[Dict[str, Any]] = []

    # 1. Verify every evidence ID claimed by winning hypothesis actually exists in retrieved store
    verified_sup_ids = [eid for eid in winner.get("supporting_evidence_ids", []) if eid in ev_by_id]
    rejected_ghost_ids = set(winner.get("supporting_evidence_ids", [])) - set(verified_sup_ids)
    if rejected_ghost_ids:
        validation_notes.append(f"Removed {len(rejected_ghost_ids)} unverified evidence reference(s).")
    winner["supporting_evidence_ids"] = verified_sup_ids

    # 2. Identify contradictory evidence explicitly
    for eid in winner.get("contradicting_evidence_ids", []):
        if eid in ev_by_id:
            ev = ev_by_id[eid]
            contradictory_evidence.append(
                {
                    "evidence_id": eid,
                    "source_type": ev["source_type"],
                    "title": ev["title"],
                    "explanation": f"Conflicts with winning hypothesis '{winner['category']}'.",
                }
            )

    # Also detect runner-up evidence that presents an alternative strong mechanism
    sorted_hyps = sorted(hypotheses, key=lambda h: h["score"], reverse=True)
    if len(sorted_hyps) >= 2:
        runner_up = sorted_hyps[1]
        if runner_up["score"] >= 0.48 and (winner["score"] - runner_up["score"]) < 0.18:
            for eid in runner_up.get("supporting_evidence_ids", [])[:2]:
                if eid in ev_by_id and eid not in verified_sup_ids:
                    contradictory_evidence.append(
                        {
                            "evidence_id": eid,
                            "source_type": ev_by_id[eid]["source_type"],
                            "title": ev_by_id[eid]["title"],
                            "explanation": (
                                f"Provides competing support for '{runner_up['category']}' "
                                f"(score={runner_up['score']:.2f})."
                            ),
                        }
                    )

    # 3. Check for prompt injection flags inside retrieved evidence
    injected_evs = [e["evidence_id"] for e in evidence_items if e.get("security_flags")]
    if injected_evs:
        validation_notes.append(
            f"Prompt-injection defense neutralized untrusted directives in {injected_evs}; "
            f"diagnosis relied strictly on verified structured telemetry and artifacts."
        )

    is_false_positive = winner["category"] == "false_positive_alert"

    # 4. Run mathematical Confidence & Uncertainty Engine
    hyp_models = [Hypothesis(**h) for h in hypotheses]
    winner_model = next(h for h in hyp_models if h.hypothesis_id == winner["hypothesis_id"])
    ev_models = []
    from app.models.schemas import EvidenceItem
    for e in evidence_items:
        ev_models.append(EvidenceItem(**e))
    missing_models = [MissingEvidenceItem(**m) for m in missing_evidence]

    breakdown = compute_calibrated_confidence(
        winning_hypothesis=winner_model,
        all_hypotheses=hyp_models,
        evidence_items=ev_models,
        missing_evidence=missing_models,
        contradictory_evidence=contradictory_evidence,
        inspected_source_count=len(inspected),
        expected_source_count=6,
        is_false_positive=is_false_positive,
    )

    # 5. Honest status determination
    if not verified_sup_ids:
        final_status = "insufficient_evidence"
        validation_notes.append("Insufficient direct evidence to confirm root cause; escalated for manual investigation.")
    elif is_false_positive:
        final_status = "false_positive"
        validation_notes.append("Verified alert shows no statistically significant platform failure.")
    elif breakdown.overall_confidence < 0.48:
        final_status = "inconclusive"
        validation_notes.append("Low calibrated confidence due to missing or conflicting evidence.")
    else:
        final_status = "diagnosed"
        validation_notes.append(
            f"All {len(verified_sup_ids)} primary claim citation(s) verified against read-only evidence store."
        )

    deterministic_root_cause = _compose_root_cause_text(winner, ev_by_id, origin, missing_evidence)
    evidence_context = "\n".join(
        f"[{eid}] ({ev_by_id[eid]['source_type']}): {ev_by_id[eid]['summary']}"
        for eid in verified_sup_ids[:8]
    )
    llm = get_llm_adapter()
    root_cause_text = llm.refine_narrative(
        task_name="root_cause_explanation",
        system_instruction="You are CausalX AI's Diagnosis Validation Agent. Summarize verified root cause strictly from cited evidence IDs.",
        evidence_context=evidence_context,
        deterministic_fallback=deterministic_root_cause,
    )

    validation_notes.extend(breakdown.calibration_notes)

    summary_msg = (
        f"Validated '{winner['category']}' (status={final_status}, "
        f"calibrated confidence={breakdown.overall_confidence:.2f}, uncertainty={breakdown.uncertainty_level}). "
        f"Verified {len(verified_sup_ids)} evidence citation(s), flagged {len(contradictory_evidence)} contradictory/competing signal(s)."
    )

    events.append(
        {
            "seq": seq_event,
            "agent_name": "Diagnosis Validation Agent",
            "phase": "diagnosis_validation",
            "action": "Verify claims & calibrate forensic confidence",
            "summary": summary_msg,
            "status": "completed",
            "tool_calls": [],
            "evidence_ids": verified_sup_ids[:8],
            "metadata": {
                "final_status": final_status,
                "confidence": breakdown.overall_confidence,
                "uncertainty_level": breakdown.uncertainty_level,
                "contradictions": len(contradictory_evidence),
                "reasoning_mode": llm.mode,
            },
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
    )

    return {
        "hypotheses": hypotheses,
        "incident_type": winner["category"],
        "is_false_positive": is_false_positive,
        "status": final_status,
        "root_cause": root_cause_text,
        "confidence": breakdown.overall_confidence,
        "confidence_breakdown": breakdown.model_dump(),
        "contradictory_evidence": contradictory_evidence,
        "validation_notes": validation_notes,
        "reasoning_mode": llm.mode,
        "events": events,
        "next_event_seq": seq_event + 1,
    }
