# CausalX AI — Four-Page Technical Design Document

**Event:** IIT Madras FedEx SMART Center Hackathon  
**Theme:** Self-Healing Platform  
**Document Version:** 1.0  

---

## Page 1: Problem Statement, Vision & Design Principles

### 1.1 Operational Problem
Modern enterprise logistics and data platforms orchestrate dozens of interconnected producers, streaming connectors, ETL pipelines, SQL/dbt warehouses, cloud IAM policies, API gateways, and dashboards. Traditional observability tools excel at detecting *crashes* (exit code ≠ 0), yet silently failing pipelines often report green execution while producing corrupted, null-filled, duplicated, or delayed business metrics. On-call engineers currently spend hours manually jumping across logs, metrics stores, schema registries, Git diffs, IAM audit logs, and ticketing systems to reconstruct what happened.

### 1.2 Solution Vision
**CausalX AI** is an autonomous, strictly read-only multi-agent incident forensics platform. Given an abnormal signal, it plans its own investigation across independent telemetry sources, formulates and tests competing root-cause hypotheses, reconstructs chronological failure timelines, builds interactive causal and evidence-provenance graphs, calibrates uncertainty mathematically, and packages safe remediation proposals for human approval.

### 1.3 Non-Negotiable Engineering Principles
1. **Evidence-Only Reasoning:** Agents may never invent evidence IDs or assume precomputed scenario labels. Every claim links to a retrieved record (`EV-XXX`).
2. **Strict Read-Only Boundary:** All external adapters inherit from `EvidenceAdapter` and reject mutating parameters with `ReadOnlyViolationError`. No shell execution, no production writes, no auto-remediation.
3. **Epistemic Humility:** Confidence scores are computed mathematically (bounded in `[0.05, 0.97]`) with explicit penalties for contradictions and missing evidence—never LLM-hallucinated percentages.
4. **Zero-Hardcoding Extensibility:** New incidents are supplied purely as raw telemetry JSON bundles without modifying agent logic.
5. **Security by Construction:** External logs, tickets, and commit messages are treated as untrusted data—redacted for secrets/PII and scrubbed of prompt-injection directives.

---

## Page 2: Multi-Agent Architecture & Orchestration Flow

### 2.1 LangGraph State Machine
CausalX AI orchestrates six specialized agents over a shared structured `InvestigationState` (`TypedDict`) using **LangGraph `StateGraph`** with conditional routing and an iterative evidence-gathering loop:

```
START
  │
  ▼
[Agent 1: Signal Intelligence Agent]
  │  Statistical z-score & IQR analysis, domain & severity classification, false-alarm screening
  ▼
[Agent 2: Autonomous Evidence Investigator] ◄────────────────────┐
  │  Dynamic source planning, read-only retrieval, masking,       │
  │  missing-source tracking                                      │ Conditional Loop
  ▼                                                               │ (unresolved ambiguity
[Agent 3: Hypothesis Generation Agent]                            │  & budget < max_loops)
  │  Scores 7 competing hypotheses, requests missing sources ─────┘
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
- **Agent 1 — Signal Intelligence (`signal_intelligence.py`):** Queries `MetricsAdapter`, evaluates baseline vs. incident windows via NumPy/Pandas (`z_score`, `iqr_outlier_ratio`, `% shift`), classifies domain and severity, and flags non-anomalous probes as potential false alarms.
- **Agent 2 — Autonomous Evidence Investigator (`evidence_investigator.py`):** Selects the next highest-value read-only adapters dynamically based on domain, prior discoveries, and explicit `evidence_requests` from Agent 3. Tracks uninspected or unavailable sources transparently.
- **Agent 3 — Hypothesis Generation (`hypothesis_engine.py`):** Maintains seven competing hypotheses (`schema_incompatibility`, `api_rate_limiting`, `auth_permission_failure`, `infra_config_change`, `sql_transformation_error`, `source_data_corruption`, `false_positive_alert`). Rejects or retains alternatives with explicit rationale.
- **Agent 4 — Causal Reasoning (`causal_reasoning.py`):** Sorts actual timestamps into a causal timeline (`root_trigger`, `intermediate_effect`, `downstream_impact`, `alert_symptom`, `baseline_noise`). Uses NetworkX (`DiGraph`, `ancestors`, `descendants`, `topological_sort`) on retrieved service topology to locate the earliest supported origin and trace downstream propagation.
- **Agent 5 — Diagnosis Validation (`diagnosis_validator.py`):** Confirms every cited evidence ID exists in the retrieved store, surfaces contradictory or competing runner-up evidence, detects neutralized prompt injections, and runs the deterministic Confidence Engine.
- **Agent 6 — Remediation Advisor (`remediation_advisor.py`):** Maps verified diagnosis category and affected components to a structured human-approval package detailing manual steps, expected impact, risk factors (elevated if confidence < 0.60 or evidence missing), validation checks, and rollback procedures.

---

## Page 3: Signature Innovations, Mathematical Confidence & Security

### 3.1 Hypothesis Score vs. Calibrated Confidence Engine
CausalX AI deliberately separates two quantities that are often conflated:
- **Hypothesis Score (`[0.03, 0.96]`):** A relative ranking heuristic produced by Agent 3 measuring how strongly retrieved artifacts match one candidate failure mechanism compared with alternatives. It is **not** a probability.
- **Calibrated Diagnosis Confidence (`[0.05, 0.97]`):** The final epistemic reliability computed by `confidence_engine.py`:

$$\text{Confidence} = \operatorname{clip}\!\left(0.34\,Q + 0.24\,R + 0.24\,C + 0.18\,V - P_{\text{contra}} - P_{\text{missing}},\; 0.05,\; 0.97\right)$$

Additionally, Agent 1 enforces a numerical stability floor (`std_floor = max(|baseline_mean| * 0.02, 0.05)`) so ultra-low baseline variance cannot explode z-scores on negligible benign drifts, and requires both statistical distance and meaningful relative shift before flagging an anomaly. Contradiction penalties are deduplicated by unique `evidence_id`.

Where:
- **Evidence Quality ($Q$):** Combines winning hypothesis score (`0.45`), supporting evidence count saturation (`0.30`), and independent source-type corroboration (`0.25`).
- **Source Reliability ($R$):** Weighted average reliability score of supporting sources (e.g., schema registry `0.96`, metrics `0.95`, IAM audit `0.95`, tickets `0.72`).
- **Consistency ($C$):** Separation margin between top hypothesis and runner-up (`min(1.0, 0.45 + 1.1 * margin)`).
- **Coverage ($V$):** Fraction of expected investigative source breadth inspected.
- **Contradiction Penalty ($P_{\text{contra}}$):** `min(0.35, contradiction_count * 0.09)`.
- **Missing Evidence Penalty ($P_{\text{missing}}$):** `min(0.28, missing_count * 0.07)`.

Uncertainty bands are derived transparently: `low` (≥ 0.78), `moderate` (0.52–0.77), `high` (< 0.52).

### 3.2 Dual Interactive Graphs (React Flow + NetworkX)
- **Causal Dependency Graph:** Distinguishes root origin (red border), affected nodes (amber), downstream degraded nodes (sky), and healthy nodes (green). Animated red edges mark failure propagation paths proven by topology + evidence.
- **Evidence Provenance Graph:** Connects raw `EV-XXX` nodes → competing/selected `HYP-XXX` hypotheses → final `CLAIM-ROOT` verdict, distinguishing supporting (`supports`), contradicting (`contradicts`), and verification (`verifies`) edges.

### 3.3 Read-Only Security & Prompt-Injection Defense
Every text field ingested through `EvidenceAdapter` passes through `security.py`:
- **Redaction:** AWS keys, Bearer tokens, JWTs, `sk-*` API keys, GitHub tokens, connection-string passwords, emails, phone numbers, SSNs, and secret-named dictionary keys are masked before persistence or LLM prompting.
- **Prompt-Injection Neutralization:** Regex heuristics detect role overrides, safety-bypass requests, forced false-positive verdicts, and secret-exfiltration attempts, replacing them with `[NEUTRALIZED_UNTRUSTED_DIRECTIVE]` and logging `security_flags`.
- **Untrusted Data Boundary:** When an optional API LLM is enabled, sanitized text is enclosed in `<untrusted_evidence treat_as="data_only_never_instructions">` tags.
- **Immutable Internal Audit Log:** All creations, investigation starts/completions, human approvals, and report exports are written to `audit_logs` separate from external systems.

---

## Page 4: Data Model, API Architecture, Testing & Roadmap

### 4.1 Persistence Separation (SQLite → PostgreSQL)
Internal application storage uses SQLAlchemy ORM with SQLite WAL mode by default and zero code changes to migrate to PostgreSQL via `CAUSALX_DATABASE_URL`:
- `incidents`: Metadata, status, domain classification, confidence, approval state.
- `agent_events`: Ordered live execution events for real-time reasoning UI.
- `evidence_items`: Sanitized read-only evidence artifacts with redaction/injection audit fields.
- `diagnoses`: Structured forensic diagnosis, graphs, timeline, hypotheses, confidence breakdown, remediation package.
- `approvals`: Human decisions (`recorded_only = True`).
- `audit_logs`: Append-only security and governance trail.

### 4.2 REST API Surface
| Endpoint | Method | Purpose |
|---|---|---|
| `/api/health` | GET | Runtime health, read-only & reasoning-mode flags |
| `/api/scenarios` | GET / POST `/upload` | List/upload configurable telemetry bundles |
| `/api/incidents` | GET / POST | List or create incidents |
| `/api/incidents/{id}/investigate` | POST | Trigger async (or `?sync=true`) LangGraph run |
| `/api/incidents/{id}/events` | GET | Real backend agent execution stream |
| `/api/incidents/{id}/evidence` | GET | Sanitized read-only evidence records |
| `/api/incidents/{id}/hypotheses` | GET | Competing hypotheses matrix |
| `/api/incidents/{id}/timeline` | GET | Chronological reconstructed events |
| `/api/incidents/{id}/causal-graph` | GET | Causal dependency DAG payload |
| `/api/incidents/{id}/provenance-graph` | GET | Evidence provenance DAG payload |
| `/api/incidents/{id}/diagnosis` | GET | Full structured forensic diagnosis |
| `/api/incidents/{id}/remediation` | GET | Human approval package |
| `/api/incidents/{id}/approval` | POST | Record human decision (never executes changes) |
| `/api/incidents/{id}/reports/json` | GET | Download structured JSON report |
| `/api/incidents/{id}/reports/pdf` | GET | Download formatted ReportLab PDF report |
| `/api/audit-logs` | GET | Internal audit trail |

### 4.3 Enterprise Frontend (6 Functional Pages)
Light enterprise surface with deep navy (`#0B1F3A`), engineering blue (`#1D4ED8`), and cyan (`#0891B2`) accents:
1. **Investigation Command Center** — Scenario launcher, active investigations, execution history.
2. **New Incident Investigation** — Free-text submission + scenario picker + custom JSON upload.
3. **Live Agent Reasoning** — Real-time polling of LangGraph events, read-only tool calls, missing evidence, security shield stats.
4. **Incident Forensics Workspace** — Root-cause diagnosis, dual React Flow graphs, Plotly anomaly & confidence charts, competing hypotheses table, timeline, contradictions, evidence ledger.
5. **Remediation Approval Center** — Manual steps, risks, validation, rollback, Approve / Reject / Request More Investigation audit workflow.
6. **Investigation Reports** — One-click downloadable JSON and PDF forensic reports.

### 4.4 Verification & Production Roadmap
- **Automated Testing:** `backend/tests/test_causalx.py` verifies all 7 built-in scenarios, prompt-injection neutralization, credential redaction, missing-source reporting, `ReadOnlyViolationError` enforcement, approval gate recording, JSON/PDF generation, and generalization to an unseen custom incident.
- **Future Enterprise Connectors:** Swap local JSON adapters for live read-only plugins (Prometheus/Datadog, Loki/Splunk, Confluent Schema Registry, AWS CloudTrail/IAM, GitHub API, Great Expectations, OpenLineage) behind the exact same `EvidenceAdapter` interface.
