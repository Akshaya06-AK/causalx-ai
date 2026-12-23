"""JSON and PDF forensic report generator (ReportLab)."""

from __future__ import annotations

import io
from datetime import datetime, timezone
from typing import Any, Dict

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import cm
from reportlab.platypus import (
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from app.models.schemas import DiagnosisResponse

_NAVY = colors.HexColor("#0B1F3A")
_BLUE = colors.HexColor("#1D4ED8")
_CYAN = colors.HexColor("#0891B2")
_SLATE = colors.HexColor("#334155")
_LIGHT = colors.HexColor("#F1F5F9")
_BORDER = colors.HexColor("#CBD5E1")


def build_json_report(diag: DiagnosisResponse, incident_title: str, incident_description: str) -> Dict[str, Any]:
    cb = diag.confidence_breakdown
    unresolved = [
        {
            "hypothesis_id": h.hypothesis_id,
            "category": h.category,
            "title": h.title,
            "score": h.score,
            "missing_evidence_needed": h.missing_evidence_needed,
            "unavailable_evidence_sources": h.unavailable_evidence_sources,
            "supporting_evidence_ids": h.supporting_evidence_ids,
            "direct_supporting_evidence_ids": h.direct_supporting_evidence_ids,
            "indirect_evidence_ids": h.indirect_evidence_ids,
            "contradicting_evidence_ids": h.contradicting_evidence_ids,
            "verdict_rationale": h.verdict_rationale or h.elimination_reason,
            "strength_vs_winner": h.strength_vs_winner,
        }
        for h in diag.hypotheses
        if h.status == "unresolved"
    ]
    winner = diag.hypotheses[0] if diag.hypotheses else None
    winning_comparison = {
        "winning_hypothesis": winner.category if winner else None,
        "winning_score": winner.score if winner else None,
        "ranking_note": "Hypothesis ranking orders relative support; lower rank does NOT disprove an uncontradicted alternative.",
        "comparisons": [
            {
                "hypothesis_id": h.hypothesis_id,
                "category": h.category,
                "status": h.status,
                "score": h.score,
                "strength_vs_winner": h.strength_vs_winner,
                "verdict_rationale": h.verdict_rationale,
            }
            for h in diag.hypotheses[1:]
        ],
    }
    return {
        "report_generated_at": datetime.now(timezone.utc).isoformat(),
        "generator": "CausalX AI Forensic Engine v1.0",
        "strict_read_only": True,
        "auto_remediation_executed": False,
        "incident_id": diag.incident_id,
        "title": incident_title,
        "description": incident_description,
        "status": diag.status,
        "incident_type": diag.incident_type,
        "domain": diag.domain,
        "severity": diag.severity,
        "is_false_positive": diag.is_false_positive,
        "detection_summary": diag.signal_analysis.model_dump(),
        "root_cause": diag.root_cause,
        "confidence": diag.confidence,
        "confidence_breakdown": cb.model_dump(),
        "confidence_explanation": {
            "formula": cb.formula_summary,
            "winning_hypothesis_score": cb.winning_hypothesis_score,
            "calibrated_diagnosis_confidence": cb.overall_confidence,
            "uncertainty_level": cb.uncertainty_level,
            "difference_explanation": cb.score_vs_confidence_note,
            "calibration_notes": cb.calibration_notes,
        },
        "evidence_ids": diag.evidence_ids,
        "contradictory_evidence": diag.contradictory_evidence,
        "missing_evidence": [m.model_dump() for m in diag.missing_evidence],
        "affected_components": diag.affected_components,
        "timeline": [t.model_dump() for t in diag.timeline],
        "no_op_changes_ignored": [
            t.model_dump() for t in diag.timeline if t.event_type == "no_op"
        ],
        "hypotheses": [h.model_dump() for h in diag.hypotheses],
        "unresolved_hypotheses": unresolved,
        "winning_hypothesis_comparison": winning_comparison,
        "causal_graph_summary": diag.causal_graph.summary,
        "remediation": diag.remediation.model_dump(),
        "validation_notes": diag.validation_notes,
        "security_summary": diag.security_summary,
        "approval_status": diag.approval_status,
        "reasoning_mode": diag.reasoning_mode,
    }


def _esc(text: Any) -> str:
    return (
        str(text or "")
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
    )


def build_pdf_report(diag: DiagnosisResponse, incident_title: str, incident_description: str) -> bytes:
    """Render an executive-grade PDF incident forensics report using ReportLab."""
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        leftMargin=1.6 * cm,
        rightMargin=1.6 * cm,
        topMargin=1.6 * cm,
        bottomMargin=1.6 * cm,
        title=f"CausalX AI Report - {diag.incident_id}",
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "CausalXTitle",
        parent=styles["Heading1"],
        fontSize=19,
        textColor=_NAVY,
        spaceAfter=4,
    )
    subtitle_style = ParagraphStyle(
        "CausalXSub",
        parent=styles["Normal"],
        fontSize=9,
        textColor=_CYAN,
        spaceAfter=12,
    )
    h2_style = ParagraphStyle(
        "CausalXH2",
        parent=styles["Heading2"],
        fontSize=12,
        textColor=_BLUE,
        spaceBefore=12,
        spaceAfter=5,
    )
    body_style = ParagraphStyle(
        "CausalXBody",
        parent=styles["Normal"],
        fontSize=9,
        leading=13,
        textColor=_SLATE,
        spaceAfter=4,
    )

    story = []
    story.append(Paragraph("CausalX AI — Incident Forensics Report", title_style))
    story.append(
        Paragraph(
            f"Incident ID: <b>{_esc(diag.incident_id)}</b>  |  Generated: "
            f"{datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')}  |  Mode: STRICT READ-ONLY",
            subtitle_style,
        )
    )

    # Executive Summary Table
    meta_rows = [
        ["Title", Paragraph(_esc(incident_title), body_style), "Status", _esc(diag.status).upper()],
        ["Classification", _esc(diag.incident_type), "Severity", _esc(diag.severity).upper()],
        ["Domain", _esc(diag.domain), "Confidence", f"{diag.confidence * 100:.1f}% ({diag.confidence_breakdown.uncertainty_level})"],
        ["Approval Status", _esc(diag.approval_status).upper(), "Reasoning Mode", _esc(diag.reasoning_mode)],
    ]
    meta_tbl = Table(meta_rows, colWidths=[3.0 * cm, 7.3 * cm, 3.0 * cm, 4.5 * cm])
    meta_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (0, -1), _LIGHT),
                ("BACKGROUND", (2, 0), (2, -1), _LIGHT),
                ("TEXTCOLOR", (0, 0), (-1, -1), _NAVY),
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("FONTNAME", (2, 0), (2, -1), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                ("GRID", (0, 0), (-1, -1), 0.5, _BORDER),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("PADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    story.append(meta_tbl)

    # Detection Summary
    story.append(Paragraph("1. Detection Summary", h2_style))
    story.append(Paragraph(_esc(incident_description), body_style))
    story.append(Paragraph(_esc(diag.signal_analysis.rationale), body_style))

    # Root Cause
    story.append(Paragraph("2. Validated Root Cause Diagnosis", h2_style))
    story.append(Paragraph(_esc(diag.root_cause), body_style))
    story.append(
        Paragraph(
            f"<b>Supporting Evidence IDs:</b> {_esc(', '.join(diag.evidence_ids) or 'None')}  |  "
            f"<b>Affected Components:</b> {_esc(', '.join(diag.affected_components) or 'None')}",
            body_style,
        )
    )

    # Hypotheses Table
    story.append(Paragraph("3. Competing Hypotheses & Evidence Relevance", h2_style))
    story.append(
        Paragraph(
            "Verdicts: <b>supported</b> (leading supported explanation), <b>weak_alternative</b> "
            "(lower-ranked with supporting evidence and no direct contradiction — NOT disproven), "
            "<b>unresolved</b> (missing/unavailable evidence or no contradiction), "
            "<b>rejected</b> (directly contradicted by retrieved evidence).",
            body_style,
        )
    )
    hyp_rows = [["Rank", "Hypothesis", "Verdict", "Score", "Direct / Indirect", "Contradicting", "Missing / Unavail."]]
    for h in diag.hypotheses:
        miss_list = h.unavailable_evidence_sources or h.missing_evidence_needed
        direct_txt = ", ".join(h.direct_supporting_evidence_ids) or "none"
        indirect_txt = ", ".join(h.indirect_evidence_ids) or "none"
        sup_cell = f"D: {direct_txt} | I: {indirect_txt}"
        hyp_rows.append(
            [
                str(h.priority_rank),
                Paragraph(_esc(h.title), body_style),
                _esc(h.status),
                f"{h.score:.2f}",
                Paragraph(_esc(sup_cell), body_style),
                Paragraph(_esc(", ".join(h.contradicting_evidence_ids) or "none"), body_style),
                Paragraph(_esc(", ".join(miss_list) or "none"), body_style),
            ]
        )
    hyp_tbl = Table(hyp_rows, colWidths=[1.0 * cm, 4.1 * cm, 2.5 * cm, 1.2 * cm, 3.6 * cm, 2.6 * cm, 2.8 * cm])
    hyp_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), _NAVY),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 7.0),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, _LIGHT]),
                ("GRID", (0, 0), (-1, -1), 0.4, _BORDER),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("PADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    story.append(hyp_tbl)

    # Verdict Rationale & Winner Comparison
    story.append(Paragraph("3b. Why Winning Hypothesis Is Stronger & Verdict Rationales", h2_style))
    for h in diag.hypotheses:
        irr_cnt = len(h.irrelevant_evidence_ids)
        story.append(
            Paragraph(
                f"• <b>#{h.priority_rank} {_esc(h.title)}</b> [{_esc(h.status)}]: "
                f"{_esc(h.verdict_rationale or h.elimination_reason or '')} "
                f"(Irrelevant records excluded: {irr_cnt}). "
                f"{_esc(h.strength_vs_winner or '')}",
                body_style,
            )
        )

    # Unresolved Hypotheses & Missing Evidence
    unresolved = [h for h in diag.hypotheses if h.status == "unresolved"]
    story.append(Paragraph("3c. Unresolved Hypotheses & Missing Evidence", h2_style))
    if unresolved:
        for h in unresolved:
            unavail_txt = ", ".join(h.unavailable_evidence_sources) or "none"
            missing_txt = ", ".join(h.missing_evidence_needed) or "none"
            story.append(
                Paragraph(
                    f"• <b>{_esc(h.title)}</b> (score={h.score:.2f}) — "
                    f"Unavailable: {_esc(unavail_txt)} | Uninspected/Missing: {_esc(missing_txt)} | "
                    f"Reason: {_esc(h.verdict_rationale or h.elimination_reason or 'Insufficient evidence to confirm or disprove.')}",
                    body_style,
                )
            )
    else:
        story.append(Paragraph("• No hypotheses remain unresolved.", body_style))

    # Timeline
    story.append(Paragraph("4. Reconstructed Incident Timeline", h2_style))
    tl_rows = [["Timestamp", "Component", "Type / Role", "Event & Evidence"]]
    for t in diag.timeline[:16]:
        role_text = f"{t.event_type} / {t.causal_role}"
        tl_rows.append(
            [
                _esc(t.timestamp[:19].replace("T", " ")),
                _esc(t.component),
                Paragraph(_esc(role_text), body_style),
                Paragraph(f"{_esc(t.title)} [{_esc(', '.join(t.evidence_ids))}]", body_style),
            ]
        )
    if len(tl_rows) > 1:
        tl_tbl = Table(tl_rows, colWidths=[3.3 * cm, 3.3 * cm, 3.4 * cm, 7.8 * cm])
        tl_tbl.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), _BLUE),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 7.5),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, _LIGHT]),
                    ("GRID", (0, 0), (-1, -1), 0.4, _BORDER),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("PADDING", (0, 0), (-1, -1), 4),
                ]
            )
        )
        story.append(tl_tbl)
    else:
        story.append(Paragraph("No timestamped timeline events retrieved.", body_style))

    # Confidence & Missing Evidence
    story.append(Paragraph("5. Confidence Calculation, Contradictions & Missing Evidence", h2_style))
    cb = diag.confidence_breakdown
    story.append(
        Paragraph(
            f"<b>Winning Hypothesis Score:</b> {cb.winning_hypothesis_score:.2f}  |  "
            f"<b>Calibrated Diagnosis Confidence:</b> {cb.overall_confidence:.3f} ({cb.uncertainty_level} uncertainty)",
            body_style,
        )
    )
    if cb.formula_summary:
        story.append(Paragraph(f"<b>Formula:</b> {_esc(cb.formula_summary)}", body_style))
    if cb.score_vs_confidence_note:
        story.append(Paragraph(_esc(cb.score_vs_confidence_note), body_style))
    story.append(
        Paragraph(
            f"Evidence Quality: {cb.evidence_quality:.3f} (x0.34) | "
            f"Source Reliability: {cb.source_reliability:.3f} (x0.24) | "
            f"Consistency: {cb.consistency_score:.3f} (x0.24) | "
            f"Coverage: {cb.coverage_score:.3f} (x0.18) | "
            f"Contradiction Penalty: -{cb.contradiction_penalty:.3f} | "
            f"Missing Evidence Penalty: -{cb.missing_evidence_penalty:.3f}",
            body_style,
        )
    )
    for note in cb.calibration_notes:
        story.append(Paragraph(f"• {_esc(note)}", body_style))
    if diag.contradictory_evidence:
        story.append(Paragraph("<b>Contradictory / Competing Evidence Flagged:</b>", body_style))
        for c in diag.contradictory_evidence:
            story.append(
                Paragraph(
                    f"• <b>{_esc(c.get('evidence_id'))}</b> ({_esc(c.get('source_type'))}): {_esc(c.get('explanation'))}",
                    body_style,
                )
            )
    if diag.missing_evidence:
        story.append(Paragraph("<b>Missing / Unavailable Evidence Sources:</b>", body_style))
        for m in diag.missing_evidence:
            story.append(Paragraph(f"• Missing <b>{_esc(m.source_type)}</b>: {_esc(m.reason)}", body_style))
    else:
        story.append(Paragraph("• No expected evidence sources were missing.", body_style))

    # Remediation & Approval
    story.append(Paragraph("6. Remediation Recommendation & Safety Gate", h2_style))
    rem = diag.remediation
    story.append(Paragraph(f"<b>Recommendation:</b> {_esc(rem.recommendation)}", body_style))
    story.append(Paragraph(f"<b>Expected Impact:</b> {_esc(rem.expected_impact)}", body_style))
    story.append(Paragraph("<b>Risks:</b> " + _esc(" | ".join(rem.risks)), body_style))
    story.append(Paragraph("<b>Validation Steps:</b> " + _esc(" | ".join(rem.validation_steps)), body_style))
    story.append(Paragraph("<b>Rollback Plan:</b> " + _esc(" | ".join(rem.rollback_plan)), body_style))
    story.append(Spacer(1, 6))
    story.append(
        Paragraph(
            f"<b>Safety Guarantee:</b> Auto-executed = FALSE | Requires Human Approval = TRUE | "
            f"Current Decision = {_esc(diag.approval_status).upper()} | Package = {_esc(rem.approval_package_id)}",
            body_style,
        )
    )

    doc.build(story)
    return buffer.getvalue()
