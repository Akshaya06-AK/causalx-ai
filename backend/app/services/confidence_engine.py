"""Mathematical Confidence and Uncertainty Engine.

Distinguishes clearly between two separate metrics:
1. Hypothesis Score (`winning_hypothesis_score`, range [0.03, 0.96]):
   Relative ranking heuristic computed by Agent 3 measuring how strongly
   retrieved artifacts match a specific failure mechanism compared with
   competing explanations. It is NOT a probability.
2. Calibrated Diagnosis Confidence (`overall_confidence`, range [0.05, 0.97]):
   Final epistemic reliability of the validated diagnosis computed from
   evidence quality, source reliability, hypothesis separation (consistency),
   investigative source coverage, minus deduplicated contradiction and
   missing-evidence penalties.
"""

from __future__ import annotations

from typing import Dict, List

from app.models.schemas import (
    ConfidenceBreakdown,
    EvidenceItem,
    Hypothesis,
    MissingEvidenceItem,
)

FORMULA_SUMMARY = (
    "confidence = clip(0.34*evidence_quality + 0.24*source_reliability + "
    "0.24*consistency_score + 0.18*coverage_score - contradiction_penalty - "
    "missing_evidence_penalty, 0.05, 0.97)"
)

SCORE_VS_CONFIDENCE_NOTE = (
    "Hypothesis score ranks how well retrieved artifacts match one candidate mechanism "
    "relative to alternatives (heuristic, not a probability). Calibrated diagnosis confidence "
    "measures overall epistemic trustworthiness after incorporating source reliability, "
    "multi-source corroboration, runner-up separation margin, investigative coverage, "
    "contradictory findings, and unavailable evidence penalties."
)


def compute_calibrated_confidence(
    *,
    winning_hypothesis: Hypothesis,
    all_hypotheses: List[Hypothesis],
    evidence_items: List[EvidenceItem],
    missing_evidence: List[MissingEvidenceItem],
    contradictory_evidence: List[Dict],
    inspected_source_count: int,
    expected_source_count: int = 6,
    is_false_positive: bool = False,
) -> ConfidenceBreakdown:
    """Compute bounded, explainable calibrated confidence in [0.05, 0.97]."""
    ev_by_id = {e.evidence_id: e for e in evidence_items}
    supporting = [ev_by_id[eid] for eid in winning_hypothesis.supporting_evidence_ids if eid in ev_by_id]

    # 1. Source reliability: mean reliability of supporting evidence
    if supporting:
        source_reliability = sum(e.reliability_score for e in supporting) / len(supporting)
        distinct_types = len({e.source_type for e in supporting})
    else:
        source_reliability = 0.25
        distinct_types = 0

    # 2. Evidence quality: blends count saturation, multi-source corroboration, and hypothesis score
    count_factor = min(1.0, len(supporting) / 4.0)
    corroboration_factor = min(1.0, distinct_types / 3.0)
    evidence_quality = (
        0.45 * winning_hypothesis.score
        + 0.30 * count_factor
        + 0.25 * corroboration_factor
    )
    if is_false_positive and len(supporting) >= 2:
        evidence_quality = max(evidence_quality, 0.78)

    # 3. Consistency score: margin between top hypothesis and runner-up
    sorted_hyps = sorted(all_hypotheses, key=lambda h: h.score, reverse=True)
    if len(sorted_hyps) >= 2:
        margin = max(0.0, sorted_hyps[0].score - sorted_hyps[1].score)
        consistency_score = min(1.0, 0.45 + margin * 1.1)
    else:
        consistency_score = 0.65

    # 4. Coverage score: inspected sources vs expected investigative breadth
    if expected_source_count > 0:
        effective_inspected = max(0, inspected_source_count)
        coverage_score = min(1.0, effective_inspected / float(expected_source_count))
    else:
        coverage_score = 0.5

    # 5. Penalties for contradictions (deduplicated by evidence_id) and missing evidence
    contra_ids = set(winning_hypothesis.contradicting_evidence_ids)
    for item in contradictory_evidence:
        eid = item.get("evidence_id")
        if eid:
            contra_ids.add(str(eid))
    contradiction_count = len(contra_ids)
    contradiction_penalty = min(0.35, contradiction_count * 0.09)

    missing_count = len({m.source_type for m in missing_evidence})
    missing_evidence_penalty = min(0.28, missing_count * 0.07)

    raw = (
        0.34 * evidence_quality
        + 0.24 * source_reliability
        + 0.24 * consistency_score
        + 0.18 * coverage_score
        - contradiction_penalty
        - missing_evidence_penalty
    )

    # Enforce strict epistemic humility: never report 100% certainty.
    overall = max(0.05, min(0.97, round(raw, 3)))

    notes: List[str] = [
        (
            f"Winning hypothesis ranking score = {winning_hypothesis.score:.2f} vs "
            f"calibrated diagnosis confidence = {overall:.3f} (see formula breakdown)."
        )
    ]
    if distinct_types >= 3:
        notes.append(f"Diagnosis corroborated across {distinct_types} independent read-only evidence source types.")
    elif distinct_types > 0:
        notes.append(f"Corroboration limited to {distinct_types} source type(s); additional cross-checks increase certainty.")
    else:
        notes.append("No direct supporting evidence linked; confidence capped low.")

    if len(sorted_hyps) >= 2:
        gap = sorted_hyps[0].score - sorted_hyps[1].score
        if gap < 0.18:
            notes.append(
                f"Narrow score margin ({gap:.2f}) between '{sorted_hyps[0].category}' and '{sorted_hyps[1].category}' — consider competing cause."
            )
        else:
            notes.append(
                f"Clear separation ({gap:.2f}) over runner-up hypothesis '{sorted_hyps[1].category}'."
            )

    if contradiction_count > 0:
        notes.append(
            f"Applied contradiction penalty (-{contradiction_penalty:.2f}) for {contradiction_count} unique conflicting evidence record(s)."
        )
    if missing_count > 0:
        notes.append(
            f"Applied missing-evidence penalty (-{missing_evidence_penalty:.2f}) for {missing_count} unavailable source(s)."
        )

    if overall >= 0.78:
        uncertainty = "low"
    elif overall >= 0.52:
        uncertainty = "moderate"
    else:
        uncertainty = "high"

    return ConfidenceBreakdown(
        overall_confidence=overall,
        winning_hypothesis_score=round(winning_hypothesis.score, 3),
        evidence_quality=round(max(0.0, min(1.0, evidence_quality)), 3),
        consistency_score=round(max(0.0, min(1.0, consistency_score)), 3),
        source_reliability=round(max(0.0, min(1.0, source_reliability)), 3),
        coverage_score=round(max(0.0, min(1.0, coverage_score)), 3),
        contradiction_penalty=round(contradiction_penalty, 3),
        missing_evidence_penalty=round(missing_evidence_penalty, 3),
        uncertainty_level=uncertainty,
        formula_summary=FORMULA_SUMMARY,
        score_vs_confidence_note=SCORE_VS_CONFIDENCE_NOTE,
        calibration_notes=notes,
    )
