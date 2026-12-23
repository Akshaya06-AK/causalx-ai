"""Agent 6: Remediation Recommendation Agent.

Produces safe remediation plans, impact & risk assessments, validation checks,
and rollback strategies packaged for human approval. NEVER executes changes.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List

from app.agents.state import InvestigationState

_PLAYBOOKS: Dict[str, Dict[str, Any]] = {
    "schema_incompatibility": {
        "recommendation": "Update the downstream schema mapping/transformation contract and backfill affected partitions after staging validation.",
        "summary": "Restore schema compatibility without disabling contract enforcement.",
        "steps": [
            {"step": 1, "action": "Freeze downstream automated consumers on affected entity", "owner": "Data Platform On-Call", "requires_human_execution": True},
            {"step": 2, "action": "Compare upstream schema version diff against downstream parser mapping", "owner": "Pipeline Engineering", "requires_human_execution": True},
            {"step": 3, "action": "Add backward-compatible alias/cast logic and contract regression tests in staging", "owner": "Pipeline Engineering", "requires_human_execution": True},
            {"step": 4, "action": "Deploy fix via pull request and execute targeted partition backfill", "owner": "Release Manager", "requires_human_execution": True},
        ],
        "expected_impact": "Eliminates silent nulls/coercion errors and restores accurate downstream tables and dashboards.",
        "risks": [
            "Backfill may temporarily increase warehouse compute load and latency.",
            "Dual-field mapping must be checked to prevent duplicate column ingestion.",
        ],
        "validation_steps": [
            "Run schema contract suite against latest upstream sample batch.",
            "Verify null ratio and row counts return within 2% of baseline across affected tables.",
            "Confirm zero parser/KeyError exceptions across two consecutive scheduled runs.",
        ],
        "rollback_plan": [
            "Revert transformation deployment commit to prior stable tag.",
            "Restore target table snapshot from pre-backfill time-travel version.",
            "Pause downstream sync until upstream team confirms stable contract version.",
        ],
    },
    "api_rate_limiting": {
        "recommendation": "Throttle ingestion concurrency with exponential backoff + jitter and request quota adjustment from API provider.",
        "summary": "Stabilize API request rates below quota limits while clearing ingestion lag safely.",
        "steps": [
            {"step": 1, "action": "Lower worker concurrency/RPS cap below documented API ceiling", "owner": "Ingestion SRE", "requires_human_execution": True},
            {"step": 2, "action": "Enable Retry-After header honoring with exponential backoff and jitter", "owner": "Backend Engineering", "requires_human_execution": True},
            {"step": 3, "action": "Drain queued backlog in bounded batches during off-peak window", "owner": "Data Platform On-Call", "requires_human_execution": True},
            {"step": 4, "action": "Submit quota review/increase request if sustained traffic exceeds tier", "owner": "Platform Lead", "requires_human_execution": True},
        ],
        "expected_impact": "Stops HTTP 429 retry storms and gradually drains ingestion lag without losing records.",
        "risks": [
            "Lowering concurrency temporarily extends end-to-end data freshness SLA.",
            "Unbounded retries during backlog drain can re-trigger rate limit windows.",
        ],
        "validation_steps": [
            "Confirm HTTP 429 response ratio drops below 0.5% for 30 consecutive minutes.",
            "Verify queue lag trend slopes steadily downward to baseline.",
            "Check record completeness count matches source event count for the incident window.",
        ],
        "rollback_plan": [
            "Restore prior concurrency configuration if throughput stalls below minimum SLA.",
            "Switch connector to dead-letter buffer mode to preserve events pending quota resolution.",
        ],
    },
    "auth_permission_failure": {
        "recommendation": "Restore least-privilege IAM role/policy bindings or complete secret rotation synchronization across dependent services.",
        "summary": "Fix authorization denial safely while preserving least-privilege security posture.",
        "steps": [
            {"step": 1, "action": "Audit recent IAM policy diff and secret rotation timestamps", "owner": "Security / IAM Team", "requires_human_execution": True},
            {"step": 2, "action": "Draft minimal least-privilege role grant restoring required read/write scope", "owner": "Security Engineering", "requires_human_execution": True},
            {"step": 3, "action": "Refresh service workload credentials/tokens after policy update", "owner": "Platform SRE", "requires_human_execution": True},
            {"step": 4, "action": "Add pre-deployment IAM policy dry-run check to CI/CD pipeline", "owner": "DevSecOps", "requires_human_execution": True},
        ],
        "expected_impact": "Resolves 401/403 pipeline denials and restores authorized data flow.",
        "risks": [
            "Over-broad policy grants violate least-privilege compliance standards.",
            "Emergency token rotation can disconnect healthy sibling services sharing the same secret.",
        ],
        "validation_steps": [
            "Confirm IAM dry-run simulator permits required action on exact resource ARN.",
            "Verify 401/403 audit denials return to zero across two execution cycles.",
            "Ensure security review confirms no wildcard privileges were added.",
        ],
        "rollback_plan": [
            "Revert IAM policy version to last audited baseline if unintended access errors appear.",
            "Disable affected service token and fall back to break-glass read-only audit mode.",
        ],
    },
    "infra_config_change": {
        "recommendation": "Roll back the regressed infrastructure configuration change and re-validate resource limits under staged canary traffic.",
        "summary": "Restore stable runtime configuration and prevent cascading resource exhaustion.",
        "steps": [
            {"step": 1, "action": "Review exact config diff and correlate with deployment timestamp", "owner": "SRE On-Call", "requires_human_execution": True},
            {"step": 2, "action": "Prepare rollback PR restoring previous known-good parameter value(s)", "owner": "Infrastructure Engineering", "requires_human_execution": True},
            {"step": 3, "action": "Deploy rollback via canary rollout while monitoring memory/pool/latency metrics", "owner": "Release Manager", "requires_human_execution": True},
            {"step": 4, "action": "Add automated config guardrails and staging load verification", "owner": "Platform Engineering", "requires_human_execution": True},
        ],
        "expected_impact": "Eliminates OOMs, timeouts, or connection pool exhaustion and restores service latency.",
        "risks": [
            "Immediate restart/rollout may briefly drop in-flight requests if graceful drain is short.",
            "Reverting memory limits could re-introduce cost variance if unmonitored.",
        ],
        "validation_steps": [
            "Verify container restarts, timeout errors, and connection wait time return to baseline.",
            "Confirm p95 latency stays within SLO over a 30-minute soak window.",
            "Run synthetic load check in staging before re-attempting the original config change.",
        ],
        "rollback_plan": [
            "Pause canary rollout immediately if error rate exceeds 1% during config change.",
            "Re-apply previous pinned deployment revision via GitOps control plane.",
        ],
    },
    "sql_transformation_error": {
        "recommendation": "Patch the defective SQL/dbt transformation logic, verify reconciliation totals in staging, and rebuild impacted analytical tables.",
        "summary": "Eliminate join fan-out or filter/aggregation drift causing silent output corruption.",
        "steps": [
            {"step": 1, "action": "Flag downstream BI dashboards with data-accuracy warning banner", "owner": "Analytics Lead", "requires_human_execution": True},
            {"step": 2, "action": "Isolate exact SQL commit diff and reproduce row-count/sum divergence in sandbox", "owner": "Analytics Engineering", "requires_human_execution": True},
            {"step": 3, "action": "Fix join keys / deduplication / filter logic and add reconciliation unit tests", "owner": "Analytics Engineering", "requires_human_execution": True},
            {"step": 4, "action": "Rebuild affected partitions atomically (blue-green table swap)", "owner": "Data Platform On-Call", "requires_human_execution": True},
        ],
        "expected_impact": "Restores financial/analytical metric accuracy and prevents duplicated aggregations.",
        "risks": [
            "Table rebuilds can temporarily lock or lag dependent BI extracts.",
            "Downstream snapshots taken during the incident window may need manual restatement.",
        ],
        "validation_steps": [
            "Confirm primary-key uniqueness test passes with zero duplicates.",
            "Reconcile aggregate revenue/row counts against immutable source ledger (<0.1% delta).",
            "Sign off with analytics stakeholder before removing warning banner.",
        ],
        "rollback_plan": [
            "Swap view/table alias back to pre-rebuild snapshot if reconciliation check fails.",
            "Revert SQL model commit and hold scheduled refresh until verified.",
        ],
    },
    "source_data_corruption": {
        "recommendation": "Quarantine corrupted source batches to a dead-letter store, apply input validation gates, and coordinate clean re-delivery with the upstream producer.",
        "summary": "Contain malformed payloads before they contaminate downstream analytical stores.",
        "steps": [
            {"step": 1, "action": "Route affected source partition/batch into quarantine table", "owner": "Data Platform On-Call", "requires_human_execution": True},
            {"step": 2, "action": "Share offending record signatures and timestamps with upstream producer team", "owner": "Data Engineering", "requires_human_execution": True},
            {"step": 3, "action": "Enable strict encoding, range, and checksum validation rules at ingestion boundary", "owner": "Pipeline Engineering", "requires_human_execution": True},
            {"step": 4, "action": "Re-ingest clean upstream snapshot after producer confirms remediation", "owner": "Data Engineering", "requires_human_execution": True},
        ],
        "expected_impact": "Prevents malformed/out-of-range records from propagating and restores clean downstream aggregates.",
        "risks": [
            "Quarantining records creates temporary completeness gaps until clean data arrives.",
            "Overly strict validation rules might reject valid edge-case records if poorly calibrated.",
        ],
        "validation_steps": [
            "Verify zero parse/encoding/range failures on quarantined re-check.",
            "Confirm checksum and row-level domain bounds match historical baseline.",
            "Reconcile completeness once clean upstream batch is ingested.",
        ],
        "rollback_plan": [
            "Preserve raw untouched landing-zone files so batches can be reprocessed without loss.",
            "Disable new strict rule only on isolated test copy if false rejections exceed threshold.",
        ],
    },
    "false_positive_alert": {
        "recommendation": "No system remediation required. Close alert as benign and optionally review alert threshold sensitivity or maintenance-window suppression.",
        "summary": "Avoid unnecessary disruptive changes when no genuine incident exists.",
        "steps": [
            {"step": 1, "action": "Confirm scheduled probe/maintenance correlation with owning team", "owner": "On-Call SRE", "requires_human_execution": True},
            {"step": 2, "action": "Document false-positive classification in alert review backlog", "owner": "Observability Team", "requires_human_execution": True},
            {"step": 3, "action": "Tune alert threshold/duration window if recurring benign spikes occur", "owner": "Observability Team", "requires_human_execution": True},
        ],
        "expected_impact": "Prevents unnecessary rollbacks and reduces engineer alert fatigue.",
        "risks": [
            "Over-suppressing alerts could delay detection of genuine subtle regressions.",
        ],
        "validation_steps": [
            "Verify platform golden signals remain healthy over the next 60 minutes.",
            "Confirm no downstream customer/SLA impact tickets were opened.",
        ],
        "rollback_plan": [
            "Keep alert rule active until threshold change is reviewed via standard pull request.",
        ],
    },
}


def run_remediation_advisor(state: InvestigationState) -> Dict[str, Any]:
    """Execute Agent 6: Generate human-approved remediation package (never auto-executes)."""
    incident_id = state["incident_id"]
    incident_type = state.get("incident_type", "infra_config_change")
    affected = state.get("affected_components", [])
    confidence = state.get("confidence", 0.5)
    missing = state.get("missing_evidence", [])
    events = list(state.get("events", []))
    seq_event = state.get("next_event_seq", 1)

    playbook = _PLAYBOOKS.get(incident_type, _PLAYBOOKS["infra_config_change"])
    risks = list(playbook["risks"])
    if confidence < 0.60:
        risks.insert(
            0,
            f"Calibrated confidence is {confidence:.2f} (elevated uncertainty). "
            "Gather missing evidence or verify hypotheses manually before making any changes.",
        )
    if missing:
        risks.append(
            f"Missing evidence source(s): {', '.join(m['source_type'] for m in missing)}."
        )

    component_note = f" Target components: {', '.join(affected)}." if affected else ""
    package_id = f"APR-{incident_id}"

    remediation = {
        "recommendation": playbook["recommendation"] + component_note,
        "summary": playbook["summary"],
        "proposed_steps": playbook["steps"],
        "expected_impact": playbook["expected_impact"],
        "risks": risks,
        "validation_steps": playbook["validation_steps"],
        "rollback_plan": playbook["rollback_plan"],
        "requires_human_approval": True,
        "auto_executed": False,
        "approval_package_id": package_id,
    }

    events.append(
        {
            "seq": seq_event,
            "agent_name": "Remediation Recommendation Agent",
            "phase": "remediation_planning",
            "action": "Generate safe remediation & human approval package",
            "summary": (
                f"Prepared human approval package '{package_id}' with {len(playbook['steps'])} proposed step(s), "
                f"{len(risks)} risk factor(s), and {len(playbook['rollback_plan'])} rollback safeguard(s). "
                "STRICT READ-ONLY: zero system changes were executed."
            ),
            "status": "completed",
            "tool_calls": [],
            "evidence_ids": [],
            "metadata": {
                "approval_package_id": package_id,
                "auto_executed": False,
                "requires_human_approval": True,
                "steps_count": len(playbook["steps"]),
            },
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
    )

    return {
        "remediation": remediation,
        "events": events,
        "next_event_seq": seq_event + 1,
    }
