"""Agent 3: Hypothesis Generation & Competing Evidence Engine.

Generates multiple competing root-cause hypotheses, validates relevance of every
retrieved evidence record (direct_support, indirect_support, direct_contradiction,
irrelevant), retains alternatives honestly, and triggers follow-up sweeps when
required evidence is missing or ambiguity remains high.

Strict Verdict Rules:
- `supported`: Top-ranked hypothesis backed by concrete supporting evidence and
  no disqualifying contradiction.
- `weak_alternative`: Lower-ranked hypothesis that has supporting evidence and is
  NOT directly contradicted. Ranking lower is NEVER treated as disproval.
- `unresolved`: Required evidence is unavailable/uninspected OR no supporting
  evidence was observed and no direct contradiction exists.
- `rejected`: Relevant retrieved evidence directly contradicts the hypothesis's
  defining causal claims (never assigned merely because another hypothesis scored higher).
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any, Dict, List, Set

from app.agents.state import InvestigationState


def _ev_text(ev: Dict[str, Any]) -> str:
    return (
        f"{ev.get('title', '')} {ev.get('summary', '')} "
        f"{json.dumps(ev.get('raw_excerpt', {}), default=str)}"
    ).lower()


def _has_any(text: str, keywords: tuple[str, ...]) -> bool:
    return any(k in text for k in keywords)


def _is_noop_config_ev(ev: Dict[str, Any]) -> bool:
    """Return True when a configuration record reports old_value == new_value."""
    if ev.get("source_type") != "configs":
        return False
    raw = ev.get("raw_excerpt", {})
    if not isinstance(raw, dict):
        return False
    if "old_value" not in raw or "new_value" not in raw:
        return False
    old_v = raw.get("old_value")
    new_v = raw.get("new_value")
    if old_v == new_v:
        return True
    if old_v is not None and new_v is not None:
        return str(old_v).strip().lower() == str(new_v).strip().lower()
    return False


def _build_relevance_records(
    evidence_items: List[Dict[str, Any]],
    direct_ids: List[str],
    indirect_ids: List[str],
    contra_ids: List[str],
    direct_reason: str,
    indirect_reason: str,
    contra_reason: str,
) -> tuple[List[Dict[str, Any]], List[str]]:
    """Classify every retrieved evidence item for one hypothesis without inventing links."""
    direct_set: Set[str] = set(direct_ids)
    indirect_set: Set[str] = set(indirect_ids) - direct_set
    contra_set: Set[str] = set(contra_ids)

    records: List[Dict[str, Any]] = []
    irrelevant_ids: List[str] = []

    for ev in evidence_items:
        eid = ev["evidence_id"]
        stype = ev.get("source_type", "unknown")
        if stype == "topology":
            continue
        if eid in contra_set:
            records.append(
                {
                    "evidence_id": eid,
                    "source_type": stype,
                    "classification": "direct_contradiction",
                    "reason": contra_reason,
                }
            )
        elif eid in direct_set:
            records.append(
                {
                    "evidence_id": eid,
                    "source_type": stype,
                    "classification": "direct_support",
                    "reason": direct_reason,
                }
            )
        elif eid in indirect_set:
            records.append(
                {
                    "evidence_id": eid,
                    "source_type": stype,
                    "classification": "indirect_support",
                    "reason": indirect_reason,
                }
            )
        else:
            irrelevant_ids.append(eid)
            irr_reason = (
                "No-op configuration record (old_value equals new_value); does not cause failure."
                if _is_noop_config_ev(ev)
                else f"Evidence from '{stype}' does not directly support or contradict this hypothesis's causal claim."
            )
            records.append(
                {
                    "evidence_id": eid,
                    "source_type": stype,
                    "classification": "irrelevant",
                    "reason": irr_reason,
                }
            )
    return records, irrelevant_ids


def run_hypothesis_engine(state: InvestigationState) -> Dict[str, Any]:
    """Execute Agent 3: Generate, validate relevance, rank, and test competing hypotheses."""
    evidence_items = state.get("evidence_items", [])
    inspected = set(state.get("inspected_sources", []))
    missing_types = {m["source_type"] for m in state.get("missing_evidence", [])}
    sig = state.get("signal_analysis", {})
    events = list(state.get("events", []))
    seq_event = state.get("next_event_seq", 1)

    def match_evidence(
        source_types: set[str],
        keywords: tuple[str, ...],
        exclude_noop_configs: bool = False,
        exclude_phrases: tuple[str, ...] = (),
    ) -> List[str]:
        hits: List[str] = []
        for ev in evidence_items:
            if source_types and ev.get("source_type") not in source_types:
                continue
            if exclude_noop_configs and _is_noop_config_ev(ev):
                continue
            txt = _ev_text(ev)
            if exclude_phrases and _has_any(txt, exclude_phrases):
                continue
            if _has_any(txt, keywords):
                hits.append(ev["evidence_id"])
        return hits

    # Negation / clean-baseline phrases that denote CONTRADICTING evidence rather than support
    _SCHEMA_CLEAN = ("no breaking", "unchanged", "compatible", "no change")
    _RATE_CLEAN = ("no 429", "zero throttling", "within quota", "no rate limit")
    _AUTH_CLEAN = ("allowed", "authorized", "no denials", "access granted")
    _SQL_CLEAN = ("no transformation logic modified", "no sql change", "transform unchanged", "no logic change")
    _CORRUPT_CLEAN = ("zero corrupt", "no corrupt", "no malformed", "checksums valid", "payload integrity verified", "all records valid")

    # --- 1. Schema incompatibility ---
    schema_direct = match_evidence(
        {"schemas"},
        ("breaking", "renamed", "removed", "type_change", "type changed", "incompatible", "dropped", "decimal", "string", "float", "column"),
        exclude_phrases=_SCHEMA_CLEAN,
    )
    schema_logs = match_evidence(
        {"logs"},
        ("schema", "missing column", "keyerror", "column not found", "field mismatch", "cast error", "unknown field", "avro", "type mismatch"),
    )
    schema_dq = match_evidence(
        {"data_quality"},
        ("null_rate", "null spike", "schema_mismatch", "type_mismatch", "unmapped", "missing_field", "coercion"),
    )
    schema_direct_all = list(dict.fromkeys(schema_direct + schema_logs))
    schema_indirect = list(dict.fromkeys([e for e in schema_dq if e not in schema_direct_all]))
    schema_support = list(dict.fromkeys(schema_direct_all + schema_indirect))
    schema_contra: List[str] = []
    if "schemas" in inspected and not schema_direct:
        schema_contra = match_evidence({"schemas"}, _SCHEMA_CLEAN)

    # --- 2. API rate limiting ---
    rate_logs = match_evidence(
        {"logs"},
        ("429", "too many requests", "rate limit", "rate_limit", "throttl", "quota exceeded", "retry-after", "backoff"),
        exclude_phrases=_RATE_CLEAN,
    )
    rate_configs = match_evidence(
        {"configs"},
        ("rate_limit", "quota", "rpm", "rps", "burst", "concurrency", "max_requests", "poll_interval"),
        exclude_noop_configs=True,
    )
    rate_metrics = match_evidence(
        {"metrics"},
        ("429", "throttle", "rate_limit", "request_rate", "retry", "queue_lag", "ingestion_lag"),
        exclude_phrases=_RATE_CLEAN,
    )
    rate_direct_all = list(dict.fromkeys(rate_logs + rate_configs))
    rate_indirect = list(dict.fromkeys([e for e in rate_metrics if e not in rate_direct_all]))
    rate_support = list(dict.fromkeys(rate_direct_all + rate_indirect))
    rate_contra = match_evidence({"logs", "metrics"}, _RATE_CLEAN) if not rate_logs else []

    # --- 3. Authentication / permission failure ---
    auth_audit = match_evidence(
        {"auth_audit"},
        ("denied", "accessdenied", "unauthorized", "forbidden", "expired", "revoked", "invalid_token", "missing_permission", "policy"),
        exclude_phrases=_AUTH_CLEAN,
    )
    auth_logs = match_evidence(
        {"logs"},
        ("401", "403", "unauthorized", "forbidden", "access denied", "accessdenied", "token expired", "permission denied", "invalid signature", "iam"),
    )
    auth_configs = match_evidence(
        {"configs"},
        ("iam", "role", "policy", "permission", "service_account", "token_ttl", "rotation", "secret", "kms", "acl"),
        exclude_noop_configs=True,
    )
    auth_direct_all = list(dict.fromkeys(auth_audit + auth_logs))
    auth_indirect = list(dict.fromkeys([e for e in auth_configs if e not in auth_direct_all]))
    auth_support = list(dict.fromkeys(auth_direct_all + auth_indirect))
    auth_contra: List[str] = []
    if "auth_audit" in inspected and not auth_audit and not auth_logs:
        auth_contra = match_evidence({"auth_audit"}, _AUTH_CLEAN)

    # --- 4. Infrastructure / configuration change ---
    cfg_changes = match_evidence(
        {"configs"},
        (
            "memory", "cpu", "pool_size", "max_connections", "timeout", "batch_size",
            "replica", "limit", "worker", "heap", "buffer", "cache_ttl", "env",
            "rate_limit", "quota", "iam", "policy", "role",
        ),
        exclude_noop_configs=True,
    )
    cfg_logs = match_evidence(
        {"logs"},
        ("oomkilled", "out of memory", "connection pool", "pool exhausted", "timeout", "readiness probe", "crashloop", "deadlock", "evicted", "connection refused"),
    )
    cfg_metrics = match_evidence(
        {"metrics"},
        ("memory", "cpu", "latency", "pool", "timeout", "restart", "error_rate"),
    )
    # Effective non-quota/non-IAM config changes + runtime exhaustion logs are direct;
    # domain-specific configs (IAM policy / rate-limit quota) or generic metrics are indirect support
    # so shared config changes remain properly credited as supporting evidence without misranking.
    domain_shared_configs = set(rate_configs) | set(auth_configs)
    cfg_runtime_direct = [eid for eid in cfg_changes if eid not in domain_shared_configs] + cfg_logs
    cfg_indirect = list(
        dict.fromkeys([eid for eid in cfg_changes if eid in domain_shared_configs] + cfg_metrics)
    )
    cfg_direct_all = list(dict.fromkeys(cfg_runtime_direct))
    cfg_support = list(dict.fromkeys(cfg_direct_all + cfg_indirect))
    cfg_contra = match_evidence(
        {"configs"},
        ("rollback verified", "all configs matched baseline"),
    ) if not cfg_changes else []

    # --- 5. SQL / transformation defect ---
    sql_commits = match_evidence(
        {"commits"},
        ("sql", "dbt", "join", "left join", "inner join", "group by", "distinct", "where ", "transform", "filter", "aggregation", "fanout", "fan-out", "coalesce"),
        exclude_phrases=_SQL_CLEAN,
    )
    sql_dq = match_evidence(
        {"data_quality"},
        ("duplicate", "row_count_inflation", "double count", "revenue", "sum_drift", "fanout", "cardinality", "reconciliation", "skew"),
    )
    sql_logs = match_evidence(
        {"logs"},
        ("dbt", "sql", "spark", "transformation", "reconciliation", "row count mismatch", "duplicate key", "join explosion", "model run"),
    )
    sql_direct_all = list(dict.fromkeys(sql_commits + sql_dq))
    sql_indirect = list(dict.fromkeys([e for e in sql_logs if e not in sql_direct_all]))
    sql_support = list(dict.fromkeys(sql_direct_all + sql_indirect))
    sql_contra: List[str] = []
    if "commits" in inspected and not sql_commits:
        # Only mark as direct contradiction when an actual commit record explicitly
        # states transformation logic was NOT modified — never from absence alone.
        sql_contra = match_evidence({"commits"}, _SQL_CLEAN)

    # --- 6. Source data corruption ---
    corrupt_dq = match_evidence(
        {"data_quality"},
        ("corrupt", "encoding", "utf-8", "mojibake", "malformed", "negative", "out_of_range", "sentinel", "garbage", "bad_record", "checksum", "parse_error", "invalid_date"),
        exclude_phrases=_CORRUPT_CLEAN,
    )
    corrupt_logs = match_evidence(
        {"logs"},
        ("corrupt", "unicode", "decode error", "parse failed", "malformed json", "invalid payload", "bad record", "poison", "checksum mismatch", "dead letter"),
        exclude_phrases=_CORRUPT_CLEAN,
    )
    corrupt_direct_all = list(dict.fromkeys(corrupt_dq + corrupt_logs))
    corrupt_indirect: List[str] = []
    corrupt_support = list(dict.fromkeys(corrupt_direct_all + corrupt_indirect))
    # IMPORTANT: Do NOT treat an unchanged schema version or unrelated schema diff
    # as contradicting source-data corruption — data corruption routinely occurs under unchanged schemas.
    corrupt_contra: List[str] = []
    if "data_quality" in inspected and not corrupt_dq and not corrupt_logs:
        corrupt_contra = match_evidence({"data_quality"}, _CORRUPT_CLEAN)

    # --- 7. False positive alert ---
    fp_direct: List[str] = []
    fp_indirect: List[str] = []
    fp_contra: List[str] = []
    if not sig.get("anomaly_detected", True):
        fp_direct.extend([e["evidence_id"] for e in evidence_items if e.get("source_type") == "metrics"])
    else:
        fp_contra.extend(sig.get("detection_evidence", []))

    for ev in evidence_items:
        txt = _ev_text(ev)
        if ev.get("source_type") in {"logs", "tickets", "configs"} and _has_any(
            txt, ("synthetic", "test alert", "dry run", "drill", "scheduled maintenance", "healthy", "all checks passed", "no errors")
        ):
            target_list = fp_direct if ev.get("source_type") == "logs" else fp_indirect
            target_list.append(ev["evidence_id"])
        if ev.get("source_type") == "logs" and str(ev.get("raw_excerpt", {}).get("level", "")).upper() in {"ERROR", "CRITICAL"}:
            fp_contra.append(ev["evidence_id"])
    fp_direct = list(dict.fromkeys(fp_direct))
    fp_indirect = list(dict.fromkeys([e for e in fp_indirect if e not in fp_direct]))
    fp_support = list(dict.fromkeys(fp_direct + fp_indirect))
    fp_contra = list(dict.fromkeys(fp_contra))

    # --- Heuristic hypothesis ranking scores (distinct from calibrated diagnosis confidence) ---
    def score_hypothesis(
        primary_hits: int,
        secondary_hits: int,
        contra_hits: int,
        bonus: float = 0.0,
    ) -> float:
        raw = 0.12 + min(0.55, primary_hits * 0.24) + min(0.26, secondary_hits * 0.12) + bonus - contra_hits * 0.16
        return round(max(0.03, min(0.96, raw)), 3)

    schema_score = score_hypothesis(
        len(schema_direct), len(schema_logs) + len(schema_dq), len(schema_contra),
        bonus=0.14 if (schema_direct and schema_logs) else (0.06 if schema_direct else 0.0),
    )
    if not schema_direct and not schema_logs:
        schema_score = min(schema_score, 0.34)

    rate_score = score_hypothesis(
        len(rate_logs), len(rate_configs) + len(rate_metrics), len(rate_contra),
        bonus=0.14 if (rate_logs and (rate_configs or rate_metrics)) else 0.0,
    )
    if not rate_logs and not rate_configs:
        rate_score = min(rate_score, 0.28)

    auth_score = score_hypothesis(
        len(auth_audit) + len(auth_logs), len(auth_configs), len(auth_contra),
        bonus=0.15 if (auth_audit and auth_logs) else 0.0,
    )
    if not auth_audit and not auth_logs:
        auth_score = min(auth_score, 0.26)

    runtime_cfg_only = [eid for eid in cfg_changes if eid not in domain_shared_configs]
    cfg_score = score_hypothesis(
        len(runtime_cfg_only), len(cfg_logs) + len(cfg_metrics) + len([e for e in cfg_changes if e in domain_shared_configs]), len(cfg_contra),
        bonus=0.16 if (runtime_cfg_only and cfg_logs) else (-0.12 if not cfg_changes else 0.0),
    )
    # Prevent generic config evidence from outranking specific root-cause evidence when both share a config record
    if rate_logs and any(eid in rate_configs for eid in cfg_changes):
        cfg_score = min(cfg_score, 0.44)
    if auth_audit and any(eid in auth_configs for eid in cfg_changes):
        cfg_score = min(cfg_score, 0.42)

    sql_score = score_hypothesis(
        len(sql_commits), len(sql_dq) + len(sql_logs), len(sql_contra),
        bonus=0.16 if (sql_commits and sql_dq) else (0.06 if sql_commits else 0.0),
    )
    if not sql_commits and not sql_dq:
        sql_score = min(sql_score, 0.30)

    corrupt_score = score_hypothesis(
        len(corrupt_dq), len(corrupt_logs), len(corrupt_contra),
        bonus=0.15 if (corrupt_dq and corrupt_logs) else 0.0,
    )
    if not corrupt_dq and not corrupt_logs:
        corrupt_score = min(corrupt_score, 0.28)

    if not sig.get("anomaly_detected", True) and not any([schema_direct, rate_logs, auth_audit, sql_commits, corrupt_dq, cfg_logs]):
        fp_score = min(0.92, 0.58 + len(fp_support) * 0.12)
    elif fp_support and not sig.get("anomaly_detected", True):
        fp_score = min(0.84, 0.46 + len(fp_support) * 0.10 - len(fp_contra) * 0.10)
    else:
        fp_score = max(0.04, 0.16 - len(fp_contra) * 0.04)

    def missing_for(required: List[str]) -> List[str]:
        return [s for s in required if s not in inspected or s in missing_types]

    def unavailable_for(required: List[str]) -> List[str]:
        return [s for s in required if s in missing_types]

    specs = [
        (
            "HYP-SCHEMA", "schema_incompatibility", "Upstream schema incompatibility",
            "An upstream contract or column/type change broke compatibility with a downstream ingestion or transformation stage.",
            "Silent schema drift frequently passes job orchestration checks while introducing nulls, dropped fields, or coercion failures.",
            schema_score, schema_direct_all, schema_indirect, schema_support, schema_contra,
            ["schemas", "data_quality", "logs"], ["schema_diff", "field_mismatch"] if schema_direct else [],
            "Directly matches schema version diff or schema/field mismatch error.",
            "Correlated data-quality symptom consistent with schema drift but not uniquely causal.",
            "Schema registry record explicitly confirms no breaking schema change or full compatibility.",
        ),
        (
            "HYP-RATELIMIT", "api_rate_limiting", "External/internal API rate limiting",
            "HTTP 429 throttling or tightened request quota limits caused ingestion retries, backoff delays, and growing lag.",
            "Quota exhaustion or uncoordinated concurrency spikes produce delayed batches without outright schema corruption.",
            rate_score, rate_direct_all, rate_indirect, rate_support, rate_contra,
            ["logs", "configs", "metrics"], ["http_429", "quota_change"] if rate_logs else [],
            "Directly reports HTTP 429 throttling, quota exhaustion, or effective rate-limit config change.",
            "Correlated lag/retry metric consistent with throttling but not standalone proof.",
            "Retrieved logs/metrics explicitly confirm no HTTP 429 or throttling occurred.",
        ),
        (
            "HYP-AUTH", "auth_permission_failure", "Authentication or IAM permission failure",
            "Expired credentials, rotated secrets, or a restrictive IAM/role policy change blocked service access to a required resource.",
            "Permission revocations and key rotations immediately manifest as 401/403 denials across dependent pipelines.",
            auth_score, auth_direct_all, auth_indirect, auth_support, auth_contra,
            ["auth_audit", "logs", "configs"], ["iam_denied", "auth_error"] if (auth_audit or auth_logs) else [],
            "Directly records IAM authorization denial or HTTP 401/403 failure.",
            "Effective IAM/security configuration change potentially affecting authorization.",
            "IAM audit stream explicitly shows authorized/allowed operations with no denials.",
        ),
        (
            "HYP-CONFIG", "infra_config_change", "Infrastructure configuration regression",
            "A runtime infrastructure parameter change (memory, connection pool, timeout, worker concurrency) degraded stability and caused downstream failures.",
            "Misconfigured resource limits or timeouts trigger cascading OOMs, pool exhaustion, and service latency spikes.",
            cfg_score, cfg_direct_all, cfg_indirect, cfg_support, cfg_contra,
            ["configs", "logs", "metrics"], ["config_diff", "runtime_exhaustion"] if (runtime_cfg_only and cfg_logs) else [],
            "Directly shows an effective runtime config change or resource exhaustion error.",
            "Indirect or shared configuration/metric evidence (e.g., quota/IAM config change or latency metric).",
            "Config audit explicitly confirms rollback/baseline match with no effective change.",
        ),
        (
            "HYP-SQL", "sql_transformation_error", "SQL / transformation logic defect",
            "A code or SQL transformation change (e.g., join cardinality, filter predicate, aggregation logic) silently corrupted analytical outputs.",
            "Analytical jobs report exit code 0 while producing duplicated rows or skewed metrics when join/filter semantics drift.",
            sql_score, sql_direct_all, sql_indirect, sql_support, sql_contra,
            ["commits", "data_quality", "logs"], ["sql_commit", "reconciliation_drift"] if sql_commits else [],
            "Directly identifies SQL/dbt logic modification or reconciliation fan-out/duplication.",
            "Correlated transformation log entry consistent with logic drift.",
            "Commit record explicitly confirms transformation/SQL logic was not modified.",
        ),
        (
            "HYP-CORRUPT", "source_data_corruption", "Upstream source-data corruption",
            "Malformed records, encoding errors, or impossible sentinel/out-of-range values entered from an upstream source feed.",
            "Unvalidated source payloads bypass contract checks and poison downstream parsers or aggregate tables.",
            corrupt_score, corrupt_direct_all, corrupt_indirect, corrupt_support, corrupt_contra,
            ["data_quality", "logs", "schemas"], ["malformed_payload", "value_corruption"] if corrupt_dq else [],
            "Directly detects malformed records, encoding errors, checksum mismatch, or sentinel values.",
            "Indirect upstream ingestion symptom.",
            "Data-quality integrity scan explicitly confirms valid checksums and zero corrupt records.",
        ),
        (
            "HYP-FP", "false_positive_alert", "False-positive alert (no active incident)",
            "Alert was triggered by benign variance, threshold sensitivity, or a scheduled test/maintenance check with no underlying service failure.",
            "Always retain a null hypothesis until statistical and log evidence proves a genuine incident.",
            round(fp_score, 3), fp_direct, fp_indirect, fp_support, fp_contra,
            ["metrics", "logs", "tickets"], ["no_anomaly"] if not sig.get("anomaly_detected", True) else [],
            "Directly confirms healthy telemetry within baseline or healthy drill log.",
            "Ticket or config note indicating a scheduled drill or maintenance window.",
            "Directly contradicts benign hypothesis: confirmed statistical anomaly or ERROR/CRITICAL failure log.",
        ),
    ]

    raw_hypotheses: List[Dict[str, Any]] = []
    for (
        hid, cat, title, stmt, plausibility, score, direct_ids, indirect_ids, sup_ids, contra_ids,
        req_sources, signals, d_reason, i_reason, c_reason
    ) in specs:
        relevance_records, irrelevant_ids = _build_relevance_records(
            evidence_items, direct_ids, indirect_ids, contra_ids, d_reason, i_reason, c_reason
        )
        raw_hypotheses.append(
            {
                "hypothesis_id": hid,
                "category": cat,
                "title": title,
                "statement": stmt,
                "plausibility_rationale": plausibility,
                "score": score,
                "supporting_evidence_ids": sup_ids,
                "direct_supporting_evidence_ids": list(dict.fromkeys(direct_ids)),
                "indirect_evidence_ids": list(dict.fromkeys([e for e in indirect_ids if e not in direct_ids])),
                "irrelevant_evidence_ids": irrelevant_ids,
                "contradicting_evidence_ids": list(dict.fromkeys(contra_ids)),
                "missing_evidence_needed": missing_for(req_sources),
                "unavailable_evidence_sources": unavailable_for(req_sources),
                "evidence_relevance": relevance_records,
                "causal_signals": signals,
            }
        )

    # Sort by ranking score (ranking orders investigation priority; ranking does NOT disprove alternatives)
    raw_hypotheses.sort(key=lambda h: h["score"], reverse=True)
    winner = raw_hypotheses[0]

    for idx, h in enumerate(raw_hypotheses, start=1):
        h["priority_rank"] = idx
        sup_cnt = len(h["supporting_evidence_ids"])
        direct_sup_cnt = len(h["direct_supporting_evidence_ids"])
        contra_cnt = len(h["contradicting_evidence_ids"])
        missing_needed = h["missing_evidence_needed"]
        unavail = h["unavailable_evidence_sources"]
        has_gap = len(missing_needed) > 0 or len(unavail) > 0

        if idx == 1 and h["score"] >= 0.55 and sup_cnt >= 1:
            h["status"] = "supported"
            rationale = (
                f"Selected as leading supported hypothesis (ranking score={h['score']:.2f}): "
                f"{direct_sup_cnt} direct and {len(h['indirect_evidence_ids'])} indirect supporting evidence record(s)."
            )
            if contra_cnt > 0:
                rationale += f" Caution: {contra_cnt} contradicting record(s) require human review."
            h["verdict_rationale"] = rationale
            h["strength_vs_winner"] = "Leading supported hypothesis."
            h["elimination_reason"] = None
        elif contra_cnt > 0:
            h["status"] = "rejected"
            rationale = (
                f"Rejected because retrieved evidence directly contradicts this hypothesis's defining "
                f"causal claim ({', '.join(h['contradicting_evidence_ids'])})."
            )
            h["verdict_rationale"] = rationale
            h["strength_vs_winner"] = (
                f"Winner '{winner['category']}' (score {winner['score']:.2f}, {len(winner['direct_supporting_evidence_ids'])} direct support) "
                f"is supported without disqualifying contradiction, whereas this hypothesis has contradicting evidence."
            )
            h["elimination_reason"] = rationale
        elif (has_gap and sup_cnt == 0) or (len(unavail) > 0 and direct_sup_cnt == 0):
            h["status"] = "unresolved"
            if unavail:
                rationale = (
                    f"Unresolved: required evidence source(s) unavailable ({', '.join(unavail)}); "
                    "cannot confirm or disprove."
                )
            else:
                rationale = (
                    f"Unresolved: required evidence source(s) not yet inspected ({', '.join(missing_needed)}); "
                    "cannot confirm or disprove."
                )
            h["verdict_rationale"] = rationale
            h["strength_vs_winner"] = (
                f"Winner '{winner['category']}' is stronger because it is corroborated by retrieved evidence "
                f"({len(winner['direct_supporting_evidence_ids'])} direct); this hypothesis lacks required evidence and is not disproven."
            )
            h["elimination_reason"] = rationale
        elif sup_cnt >= 1:
            # Lower-ranked hypothesis with supporting evidence and NO direct contradiction
            # MUST remain `weak_alternative`, NEVER `rejected`.
            h["status"] = "weak_alternative"
            shared = set(h["supporting_evidence_ids"]) & set(winner["supporting_evidence_ids"])
            shared_clause = (
                f" Shares evidence {sorted(shared)} with '{winner['category']}'."
                if shared
                else ""
            )
            rationale = (
                f"Weak alternative (NOT disproven): backed by {direct_sup_cnt} direct and "
                f"{len(h['indirect_evidence_ids'])} indirect evidence record(s) with no direct contradiction."
                f"{shared_clause}"
            )
            if has_gap:
                gap_list = unavail if unavail else missing_needed
                rationale += f" Required source(s) still missing/unavailable: {', '.join(gap_list)}."
            h["verdict_rationale"] = rationale
            h["strength_vs_winner"] = (
                f"'{winner['category']}' ranks higher ({winner['score']:.2f} vs {h['score']:.2f}) with "
                f"{len(winner['direct_supporting_evidence_ids'])} direct supporting record(s) matching the primary "
                f"mechanism; lower rank does not disprove this alternative."
            )
            h["elimination_reason"] = None
        else:
            # No supporting evidence observed AND no direct contradiction found.
            h["status"] = "unresolved"
            rationale = (
                "Unresolved (not disproven): no supporting evidence observed across inspected sources, "
                "and no retrieved evidence directly contradicts its defining causal claim."
            )
            h["verdict_rationale"] = rationale
            h["strength_vs_winner"] = (
                f"'{winner['category']}' ranks higher because it has concrete supporting evidence "
                f"({', '.join(winner['direct_supporting_evidence_ids'][:3]) or ', '.join(winner['supporting_evidence_ids'][:3])})."
            )
            h["elimination_reason"] = rationale

    runner_up = raw_hypotheses[1]

    # Decide autonomously whether another investigation loop is worthwhile
    iteration = state.get("iteration", 1)
    max_iters = state.get("max_iterations", 3)
    uninspected_needed: List[str] = []
    for h in raw_hypotheses[:3]:
        for s in h["missing_evidence_needed"]:
            if s not in inspected and s not in missing_types and s not in uninspected_needed:
                uninspected_needed.append(s)

    margin = winner["score"] - runner_up["score"]
    needs_more = False
    if iteration < max_iters and uninspected_needed:
        if margin < 0.25 or winner["score"] < 0.72 or len(winner["supporting_evidence_ids"]) < 3 or iteration == 1:
            needs_more = True

    summary_msg = (
        f"Evaluated {len(raw_hypotheses)} competing hypotheses with per-evidence relevance validation. "
        f"Leading candidate: '{winner['title']}' (status={winner['status']}, score={winner['score']:.2f}, "
        f"{len(winner['direct_supporting_evidence_ids'])} direct / {len(winner['indirect_evidence_ids'])} indirect). "
        f"Runner-up: '{runner_up['title']}' (status={runner_up['status']}, score={runner_up['score']:.2f}, margin={margin:.2f}). "
    )
    if needs_more:
        summary_msg += f"Requesting follow-up inspection of {uninspected_needed[:3]} to resolve uncertainty."
    else:
        summary_msg += "Advancing to causal reasoning (ranking does not disprove uncontradicted alternatives)."

    events.append(
        {
            "seq": seq_event,
            "agent_name": "Hypothesis Generation Agent",
            "phase": "hypothesis_testing",
            "action": "Validate evidence relevance & classify competing hypotheses",
            "summary": summary_msg,
            "status": "completed",
            "tool_calls": [],
            "evidence_ids": winner["supporting_evidence_ids"][:6],
            "metadata": {
                "winning_hypothesis": winner["category"],
                "winning_score": winner["score"],
                "runner_up": runner_up["category"],
                "runner_up_status": runner_up["status"],
                "margin": round(margin, 3),
                "needs_more_evidence": needs_more,
                "requested_sources": uninspected_needed[:3] if needs_more else [],
            },
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
    )

    return {
        "hypotheses": raw_hypotheses,
        "winning_hypothesis_id": winner["hypothesis_id"],
        "evidence_requests": uninspected_needed[:3] if needs_more else [],
        "needs_more_evidence": needs_more,
        "events": events,
        "next_event_seq": seq_event + 1,
    }
