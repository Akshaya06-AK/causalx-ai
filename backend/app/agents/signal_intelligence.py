"""Agent 1: Signal Intelligence Agent.

Performs statistical anomaly detection (z-score, IQR outlier ratio, relative shift),
classifies incident domain & severity, and screens genuine incidents from false alarms.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List

import numpy as np
import pandas as pd

from app.agents.state import InvestigationState
from app.tools.evidence_tools import build_tool_registry


def _detect_domain(text: str, metric_names: List[str]) -> str:
    combined = (text + " " + " ".join(metric_names)).lower()
    if any(k in combined for k in ("schema", "column", "contract", "field", "dtype", "avro", "parquet")):
        return "data_pipeline"
    if any(k in combined for k in ("429", "rate limit", "throttle", "quota", "api latency", "backoff")):
        return "api_gateway"
    if any(k in combined for k in ("401", "403", "auth", "permission", "iam", "token", "credential", "role", "denied")):
        return "security_iam"
    if any(k in combined for k in ("sql", "dbt", "join", "aggregation", "duplicate", "revenue", "transform")):
        return "analytics_sql"
    if any(k in combined for k in ("corrupt", "encoding", "malformed", "nan", "null spike", "negative", "invalid")):
        return "source_data"
    if any(k in combined for k in ("memory", "cpu", "timeout", "pool", "config", "kubernetes", "infra", "oom", "connection")):
        return "infrastructure"
    return "data_platform"


def run_signal_intelligence(state: InvestigationState) -> Dict[str, Any]:
    """Execute Agent 1: Signal Intelligence & Statistical Anomaly Detection."""
    dataset = state["dataset"]
    registry = build_tool_registry(dataset)
    seq_ev = state.get("next_evidence_seq", 1)
    seq_event = state.get("next_event_seq", 1)

    evidence_items = list(state.get("evidence_items", []))
    tool_history = list(state.get("tool_history", []))
    missing_evidence = list(state.get("missing_evidence", []))
    inspected_sources = list(state.get("inspected_sources", []))
    events = list(state.get("events", []))

    def next_ev_id() -> str:
        nonlocal seq_ev
        eid = f"EV-{seq_ev:03d}"
        seq_ev += 1
        return eid

    metrics_adapter = registry["metrics"]
    fetched, tool_rec, is_missing, reason = metrics_adapter.execute_read_only(
        agent_name="Signal Intelligence Agent",
        call_id=f"TC-{len(tool_history) + 1:03d}",
        rationale="Retrieve baseline and incident-window telemetry metrics for statistical anomaly verification.",
        next_evidence_id=next_ev_id,
    )
    tool_history.append(tool_rec.model_dump())
    if "metrics" not in inspected_sources:
        inspected_sources.append("metrics")

    if is_missing:
        missing_evidence.append(
            {
                "source_type": "metrics",
                "reason": reason,
                "impact_on_diagnosis": "Statistical verification relies solely on secondary logs and signal payload.",
                "recommended_collection_step": "Verify telemetry store retention and scrape job health.",
            }
        )
    else:
        evidence_items.extend([e.model_dump() for e in fetched])

    # Statistical analysis on retrieved metric series using NumPy & Pandas
    metric_summaries: List[Dict[str, Any]] = []
    max_z = 0.0
    max_iqr_ratio = 0.0
    pct_changes: Dict[str, float] = {}
    detection_evidence: List[str] = []
    false_positive_indicators: List[str] = []
    metric_names: List[str] = []
    anomalous_series_count = 0

    for ev in fetched:
        series = ev.raw_excerpt
        name = str(series.get("name", "metric"))
        metric_names.append(name)
        baseline = np.asarray(series.get("baseline", []), dtype=float)
        incident = np.asarray(series.get("incident_window", []), dtype=float)
        unit = str(series.get("unit", ""))

        baseline = baseline[np.isfinite(baseline)]
        incident = incident[np.isfinite(incident)]
        if baseline.size < 2 or incident.size < 1:
            continue

        b_series = pd.Series(baseline)
        i_series = pd.Series(incident)

        b_mean = float(b_series.mean())
        b_std = float(b_series.std(ddof=1))
        if not np.isfinite(b_std):
            b_std = 0.0
        i_mean = float(i_series.mean())
        i_max = float(i_series.max())

        # Numerical stability floor prevents ultra-low baseline variance (e.g., std=0.0001
        # around a steady mean of 100.0) from inflating z-scores into misleading spikes.
        std_floor = max(abs(b_mean) * 0.02, 0.05)
        low_variance_stabilized = b_std < std_floor
        effective_std = max(b_std, std_floor)
        raw_z_score = abs(i_mean - b_mean) / effective_std
        z_score = min(raw_z_score, 50.0)

        q1 = float(b_series.quantile(0.25))
        q3 = float(b_series.quantile(0.75))
        iqr_floor = max(abs(b_mean) * 0.03, 0.05)
        iqr = max(q3 - q1, iqr_floor)
        lower_fence = q1 - 1.5 * iqr
        upper_fence = q3 + 1.5 * iqr
        outliers = ((i_series < lower_fence) | (i_series > upper_fence)).sum()
        iqr_ratio = float(outliers / len(i_series))

        if abs(b_mean) > 1e-6:
            pct_change = (i_mean - b_mean) / abs(b_mean) * 100.0
        elif abs(i_mean - b_mean) < 1e-6:
            pct_change = 0.0
        else:
            pct_change = (i_mean - b_mean) * 100.0

        # Require meaningful relative shift alongside statistical distance so tiny
        # benign drifts on flat baselines are never misclassified as severe anomalies.
        is_series_anomalous = bool(
            (z_score >= 2.8 and abs(pct_change) >= 20.0)
            or (iqr_ratio >= 0.45 and abs(pct_change) >= 25.0)
        )
        if is_series_anomalous:
            anomalous_series_count += 1
            detection_evidence.append(ev.evidence_id)

        max_z = max(max_z, round(z_score, 2))
        max_iqr_ratio = max(max_iqr_ratio, round(iqr_ratio, 2))
        pct_changes[name] = round(pct_change, 1)

        metric_summaries.append(
            {
                "evidence_id": ev.evidence_id,
                "name": name,
                "service": series.get("service", "platform"),
                "unit": unit,
                "baseline_mean": round(b_mean, 4),
                "baseline_std": round(b_std, 6),
                "effective_std": round(effective_std, 4),
                "std_floor": round(std_floor, 4),
                "low_variance_stabilized": low_variance_stabilized,
                "incident_mean": round(i_mean, 4),
                "incident_max": round(i_max, 4),
                "z_score": round(z_score, 2),
                "z_score_capped": raw_z_score > 50.0,
                "iqr_outlier_ratio": round(iqr_ratio, 2),
                "pct_change": round(pct_change, 1),
                "is_anomalous": is_series_anomalous,
                "timestamps_baseline": series.get("baseline_timestamps", []),
                "timestamps_incident": series.get("incident_timestamps", []),
                "baseline_values": [round(float(x), 3) for x in baseline.tolist()],
                "incident_values": [round(float(x), 3) for x in incident.tolist()],
            }
        )

    signal_meta = dataset.get("signal", {})
    alert_text = f"{state.get('title', '')} {state.get('description', '')} {signal_meta.get('summary', '')}"
    domain = _detect_domain(alert_text, metric_names)

    # Anomaly requires at least one series exceeding both statistical distance AND
    # relative magnitude thresholds (never bare z-score alone on low-variance baselines).
    anomaly_detected = anomalous_series_count > 0

    # Distinguish false positive indicators carefully without hardcoding scenario names
    if not anomaly_detected and metric_summaries:
        false_positive_indicators.append(
            f"No metric exceeded statistical anomaly threshold (max z-score={max_z:.2f}, max IQR outlier ratio={max_iqr_ratio:.2f})."
        )
    if signal_meta.get("synthetic_probe") or signal_meta.get("scheduled_window"):
        false_positive_indicators.append(
            "Signal metadata indicates an alert fired during a scheduled maintenance or synthetic probe check."
        )

    is_genuine_incident = anomaly_detected or (not metric_summaries and state.get("severity") in {"high", "critical"})

    # Calibrate severity from statistical deviation and business domain
    declared_sev = state.get("severity", "high")
    if not is_genuine_incident:
        severity = "low"
        classification = "potential_false_alarm"
    elif max_z >= 8.0 or declared_sev == "critical":
        severity = "critical"
        classification = "confirmed_anomaly"
    elif max_z >= 4.5 or anomalous_series_count >= 2:
        severity = "high"
        classification = "confirmed_anomaly"
    else:
        severity = declared_sev if declared_sev in {"low", "medium", "high", "critical"} else "medium"
        classification = "elevated_signal"

    rationale = (
        f"Analyzed {len(metric_summaries)} telemetry series: {anomalous_series_count} showed statistically significant "
        f"deviations (max z-score={max_z:.2f}, max IQR outlier ratio={max_iqr_ratio:.2f}). "
        f"Classified domain='{domain}', severity='{severity}', genuine_incident={is_genuine_incident}."
    )

    signal_analysis = {
        "is_genuine_incident": is_genuine_incident,
        "anomaly_detected": anomaly_detected,
        "classification": classification,
        "domain": domain,
        "severity": severity,
        "max_z_score": round(max_z, 2),
        "max_iqr_outlier_ratio": round(max_iqr_ratio, 2),
        "pct_change_summary": pct_changes,
        "metric_summaries": metric_summaries,
        "detection_evidence": detection_evidence,
        "false_positive_indicators": false_positive_indicators,
        "rationale": rationale,
    }

    events.append(
        {
            "seq": seq_event,
            "agent_name": "Signal Intelligence Agent",
            "phase": "signal_detection",
            "action": "Statistical anomaly screening & domain classification",
            "summary": rationale,
            "status": "completed",
            "tool_calls": [tool_rec.model_dump()],
            "evidence_ids": [e.evidence_id for e in fetched],
            "metadata": {
                "domain": domain,
                "severity": severity,
                "max_z_score": round(max_z, 2),
                "anomalous_series": anomalous_series_count,
                "is_genuine_incident": is_genuine_incident,
            },
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
    )

    return {
        "signal_analysis": signal_analysis,
        "evidence_items": evidence_items,
        "tool_history": tool_history,
        "missing_evidence": missing_evidence,
        "inspected_sources": inspected_sources,
        "events": events,
        "next_evidence_seq": seq_ev,
        "next_event_seq": seq_event + 1,
        "severity": severity,
    }
