# CausalX AI — Four-Page Technical Design Document

**Event:** IIT Madras FedEx SMART Center Hackathon  
**Theme:** Self-Healing Platform  
**Document Version:** 1.1  
**Current Execution Mode:** `deterministic_local` (configurable LLM adapter present; no external LLM invoked in the current demo)  
**Evidence Mode:** Local read-only scenario/dataset JSON adapters (live enterprise connectors are future integrations)

---

## Page 1: Problem Statement, Vision & Design Principles

### 1.1 Operational Problem
Modern enterprise logistics and data platforms orchestrate interconnected producers, streaming connectors, ETL pipelines, SQL/dbt warehouses, cloud IAM policies, API gateways, and dashboards. Traditional observability tools excel at detecting *crashes* (exit code ≠ 0), yet silently failing pipelines often report green execution while producing corrupted, null-filled, duplicated, or delayed business metrics. On-call engineers currently spend hours manually jumping across logs, metrics stores, schema registries, Git diffs, IAM audit logs, and ticketing systems to reconstruct what happened.

### 1.2 Solution Vision & Current Demo Scope
**CausalX AI** is an autonomous, strictly read-only multi-agent incident forensics platform. Given an abnormal signal, it plans its own investigation across available evidence sources, formulates and tests competing root-cause hypotheses, reconstructs chronological failure timelines, builds interactive causal and evidence-provenance graphs, calibrates uncertainty mathematically, and packages safe remediation proposals for human approval.

In the **current hackathon demo**, all reasoning executes locally in `deterministic_local` mode using rule-based and statistical analysis—no external LLM API is invoked. The backend includes a configurable `LLMAdapter` (`backend/app/tools/llm_adapter.py`) supporting optional `openai`, `openai_compatible`, and `gemini` providers when explicitly configured via environment variables, with automatic fallback to `deterministic_local`. All current investigations operate against **local read-only evidence/scenario JSON adapters** (7 built-in raw-telemetry bundles plus custom JSON uploads); live enterprise connectors are planned future integrations.

### 1.3 Non-Negotiable Engineering Principles
1. **Evidence-Only Reasoning:** Agents may never invent evidence IDs or assume precomputed scenario labels. Every claim links to a retrieved record (`EV-XXX`).
2. **Strict Read-Only Boundary:** All evidence adapters inherit from `EvidenceAdapter` and reject mutating parameters with `ReadOnlyViolationError`. No shell execution, no production writes, no auto-remediation.
3. **Epistemic Humility:** Confidence scores are computed mathematically (bounded in `[0.05, 0.97]`) with explicit penalties for contradictions and missing evidence—never LLM-generated percentages.
4. **Zero-Hardcoding Extensibility:** New incidents are supplied purely as raw telemetry JSON bundles without modifying agent logic.
5. **Security by Construction:** External logs, tickets, and commit messages are treated as untrusted data—masked for secrets/PII and scrubbed of prompt-injection directives before persistence or optional future LLM prompting.

---

## Page 2: Multi-Agent Architecture & Orchestration Flow

### 2.1 LangGraph State Machine
CausalX AI orchestrates six specialized agents over a shared structured `InvestigationState` (`TypedDict`) using **LangGraph `StateGraph`** with conditional routing and an iterative evidence-gathering loop (default budget `CAUSALX_MAX_INVESTIGATION_LOOPS = 3`):

```
START
  │
  ▼
[Agent 1: Signal Intelligence Agent]
  │  Statistical z-score & IQR analysis, domain & severity classification, false-alarm screening
  ▼
[Agent 2: Autonomous Evidence Investigator] ◄────────────────────┐
  │  Dynamic source planning, local read-only retrieval,         │
  │  masking, missing-source tracking                            │ Conditional Loop
  ▼                                                              │ (needs_more_evidence &
[Agent 3: Hypothesis Generation Agent]                           │  iteration < max_iterations)
  │  Scores 7 competing hypotheses, requests missing sources ────┘
  ▼ (sufficient evidence or loop budget reached)
[Agent 4: Causal Reasoning Agent]
  │  Timestamped timeline, NetworkX causal DAG, origin vs downstream, provenance graph
  ▼
[Agent 5: Diagnosis Validation Agent]
  │  Verifies claim IDs, flags contradictions, computes calibrated confidence
  ▼
[Agent 6: Remediation Recommendation Agent]
  │  Playbook steps, risks, validation checks, rollback plan, human approval package
  ▼
END
```

### 2.2 Agent Responsibilities
- **Agent 1 — Signal Intelligence (`signal_intelligence.py`):** Queries `MetricsAdapter` (local JSON series), evaluates baseline vs. incident windows via NumPy/Pandas (`z_score`, `iqr_outlier_ratio`, `% shift`), classifies domain and severity, and flags non-anomalous probes as potential false alarms.
- **Agent 2 — Autonomous Evidence Investigator (`evidence_investigator.py`):** Dynamically selects the next highest-value local read-only adapters (`metrics`, `logs`, `schemas`, `configs`, `commits`, `data_quality`, `topology`, `auth_audit`, `tickets`) based on domain, prior findings, and explicit `evidence_requests` from Agent 3. Tracks uninspected or unavailable sources transparently.
- **Agent 3 — Hypothesis Generation (`hypothesis_engine.py`):** Evaluates seven competing hypotheses (`schema_incompatibility`, `api_rate_limiting`, `auth_permission_failure`, `infra_config_change`, `sql_transformation_error`, `source_data_corruption`, `false_positive_alert`). Assigns each a verdict of `supported`, `weak_alternative`, `unresolved`, or `rejected`, and tags every non-topology artifact as `direct_support`, `indirect_support`, `direct_contradiction`, or `irrelevant`. Ranking lower never disproves a hypothesis; unavailable sources preserve `unresolved` status.
- **Agent 4 — Causal Reasoning (`causal_reasoning.py`):** Sorts actual timestamps into a chronological timeline (`root_trigger`, `intermediate_effect`, `downstream_impact`, `alert_symptom`, `baseline_noise`, and `irrelevant_change` for `no_op` configuration records where `old_value == new_value`). Uses NetworkX (`DiGraph`, `ancestors`, `descendants`, `topological_sort`) on retrieved service topology to locate the earliest supported origin and trace downstream propagation.
- **Agent 5 — Diagnosis Validation (`diagnosis_validator.py`):** Confirms every cited evidence ID exists in the retrieved store, surfaces contradictory evidence, invokes `LLMAdapter.refine_narrative()` (which returns the deterministic explanation verbatim in `deterministic_local` mode), and runs the mathematical Confidence Engine.
- **Agent 6 — Remediation Advisor (`remediation_advisor.py`):** Maps the verified diagnosis category and affected components to a structured human-approval package (`requires_human_approval = True`, `auto_executed = False`) detailing manual steps, expected impact, risks (elevated if confidence `< 0.60` or evidence is missing), validation checks, and rollback procedures.

---

## Page 3: Signature Innovations, Mathematical Confidence & Security

### 3.1 Hypothesis Score vs. Calibrated Confidence Engine
CausalX AI separates two distinct metrics:
- **Hypothesis Score (`[0.03, 0.96]`):** Agent 3 relative ranking heuristic—**not** a probability.
- **Calibrated Diagnosis Confidence (`[0.05, 0.97]`):** Epistemic reliability from `confidence_engine.py`:

$$\text{Confidence} = \operatorname{clip}\!\left(0.34\,Q + 0.24\,R + 0.24\,C + 0.18\,V - P_{\text{contra}} - P_{\text{missing}},\; 0.05,\; 0.97\right)$$

Agent 1 enforces a numerical stability floor (`std_floor = max(|baseline_mean| * 0.02, 0.05)`, `z_score` capped at `50.0`) so ultra-low baseline variance cannot inflate benign drifts.

Where:
- **Evidence Quality ($Q$):** `0.45*winning_score + 0.30*min(1, support_count/4) + 0.25*min(1, distinct_sources/3)` (floor `0.78` for false positives with `>= 2` supporting items).
- **Source Reliability ($R$):** Mean reliability of supporting items (`schemas` 0.96; `metrics`/`configs`/`auth_audit` 0.95; `data_quality` 0.94; `commits` 0.93; `logs` 0.92 error/critical, 0.84 other; `topology` 0.91; `tickets` 0.72; `0.25` if none).
- **Consistency ($C$):** Top-two margin `min(1.0, 0.45 + 1.1*margin)` (`0.65` if `< 2` hypotheses).
- **Coverage ($V$):** `min(1.0, inspected_source_count / 6)`.
- **Contradiction Penalty ($P_{\text{contra}}$):** `min(0.35, unique_contradiction_ids * 0.09)`.
- **Missing Evidence Penalty ($P_{\text{missing}}$):** `min(0.28, unique_missing_source_types * 0.07)`.

Uncertainty bands: `low` (`>= 0.78`), `moderate` (`0.52–0.77`), `high` (`< 0.52`).

### 3.2 Dual Graphs & Configurable LLM Adapter
- **Causal Dependency Graph (NetworkX + React Flow):** Highlights root origin, affected, downstream degraded, and healthy nodes grounded strictly in retrieved topology and evidence.
- **Evidence Provenance Graph:** Links `EV-XXX` → `HYP-XXX` → `CLAIM-ROOT` with supporting, contradicting, and verification edges.
- **Configurable LLM Adapter (`llm_adapter.py`):** Supports `deterministic` (default), `openai`, `openai_compatible`, and `gemini` via `CAUSALX_LLM_PROVIDER` and backend-only `CAUSALX_LLM_API_KEY` (never exposed to frontend). **No external LLM is invoked in the current demo** (`deterministic_local`).

### 3.3 Read-Only Security & Prompt-Injection Defense
Every text field ingested through `EvidenceAdapter` passes through `security.py`:
- **Secret/PII Redaction:** Masks AWS keys, Bearer tokens, JWTs, `sk-*` keys, GitHub tokens, connection-string passwords, emails, phones, SSNs, and secret-named keys before persistence.
- **Prompt-Injection Neutralization:** Detects role overrides, safety bypasses, forced verdicts, secret exfiltration, and control delimiters; replaces with `[NEUTRALIZED_UNTRUSTED_DIRECTIVE]` and records `security_flags`.
- **Untrusted Data Boundary:** Wraps sanitized text in `<untrusted_evidence treat_as="data_only_never_instructions">` tags if an optional API LLM is ever enabled.
- **Append-Only Internal Audit Log:** Incident events, approvals, and report exports are appended via inserts to internal `audit_logs`. (DB-level WORM/cryptographic immutability is not enforced in the current build.)

---

## Page 4: Data Model, API Architecture, Testing & Roadmap

### 4.1 Persistence Separation (SQLite → PostgreSQL)
Internal storage uses SQLAlchemy ORM with SQLite WAL mode (`foreign_keys=ON`, `journal_mode=WAL`) and PostgreSQL compatibility via `CAUSALX_DATABASE_URL`: `incidents` (metadata, confidence, reasoning mode, approval state), `agent_events` (ordered LangGraph events), `evidence_items` (sanitized records + security flags), `diagnoses` (graphs, timeline, hypotheses, confidence breakdown, remediation), `approvals` (`recorded_only = True`), and `audit_logs` (append-only, insert-only by app code).

### 4.2 REST API Surface (21 Operations across 20 Paths)
| Endpoint | Method(s) | Purpose |
|---|---|---|
| `/api/health` | GET | Health, read-only & reasoning-mode flags |
| `/api/scenarios`, `/api/scenarios/{id}` | GET | List or inspect local scenario JSON bundles |
| `/api/scenarios/upload` | POST | Upload custom `.json` dataset (≤ 5 MB) |
| `/api/incidents`, `/api/incidents/{id}` | GET / POST | List, create, or fetch incident summary |
| `/api/incidents/{id}/investigate` | POST | Run async (or `?sync=true`) LangGraph workflow |
| `/api/incidents/{id}/events`, `/evidence` | GET | Agent execution events or sanitized evidence |
| `/api/incidents/{id}/hypotheses`, `/timeline` | GET | Hypotheses/verdicts or timeline (incl. `no_op`) |
| `/api/incidents/{id}/causal-graph`, `/provenance-graph` | GET | Causal or evidence provenance DAG payload |
| `/api/incidents/{id}/diagnosis`, `/remediation` | GET | Full diagnosis or human approval package |
| `/api/incidents/{id}/approval`, `/approvals` | POST / GET | Record or view human decision history |
| `/api/incidents/{id}/reports/json`, `/pdf` | GET | Download JSON or ReportLab PDF report |
| `/api/audit-logs` | GET | Append-only internal audit log |

### 4.3 Enterprise Frontend (6 Functional Pages)
React + Vite + TypeScript + Tailwind CSS (navy `#0B1F3A`, blue `#1D4ED8`, cyan `#0891B2`): (1) **Investigation Command Center**, (2) **New Incident Investigation**, (3) **Live Agent Reasoning**, (4) **Incident Forensics Workspace** (React Flow graphs + Plotly charts), (5) **Remediation Approval Center** (Approve / Reject / Request Further Investigation), (6) **Investigation Reports** (JSON & PDF).

### 4.4 Automated Testing & Future Integrations
- **Tests (`backend/tests/test_causalx.py`):** 22 pytest cases collected covering health/scenarios, all 7 local scenarios, `ReadOnlyViolationError`, redaction & prompt-injection defense, approval gate (`recorded_only = True`), JSON/PDF exports, an unseen custom incident, and regressions for missing `auth_audit`/`commits` (`unresolved`), `no_op` config exclusion, low-variance stability, deduplicated contradiction penalties, `weak_alternative` retention, unchanged-schema relevance, genuine contradictions, and shared config support.
- **Limits & Future Integrations:** Current demo uses `deterministic_local` mode, local synthetic/uploaded JSON evidence adapters, SQLite default, and regex sanitization/matching. Live read-only connectors (Prometheus/Datadog, Loki/Splunk, Confluent Schema Registry, AWS CloudTrail/IAM, GitHub API, Great Expectations, OpenLineage), optional external LLM synthesis, and DB-level immutable audit enforcement are **future integrations** behind `EvidenceAdapter` and `LLMAdapter`.
