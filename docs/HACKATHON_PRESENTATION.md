# CausalX AI — Hackathon Presentation Outline

**IIT Madras FedEx SMART Center Hackathon | Track: Self-Healing Platform**  
**Target Duration:** 6–8 minutes pitch + 3–4 minutes live demo

---

## Slide 1 — Title & Hook (30s)
- **CausalX AI**: Autonomous Incident Forensics & Root Cause Intelligence
- Tagline: *When pipelines report "SUCCESS" while silently corrupting business data, CausalX AI investigates like a principal SRE—autonomously, explainably, and strictly read-only.*

## Slide 2 — The Real Enterprise Pain (45s)
- Enterprise logistics/data stacks span APIs, ingestion connectors, ETL jobs, warehouses, IAM policies, and BI dashboards.
- **Silent failures** (exit code 0, broken data) bypass conventional monitoring.
- Engineers waste critical MTTR stitching logs, schema diffs, Git commits, IAM audits, and metrics manually.
- Why dashboards & chatbots fall short: they display symptoms or guess without evidence verification.

## Slide 3 — CausalX AI Architecture: 6-Agent LangGraph Engine (60s)
- Visual diagram of the LangGraph `StateGraph` with the adaptive loop between Agent 2 & Agent 3:
  1. Signal Intelligence (z-score / IQR statistical verification)
  2. Autonomous Evidence Investigator (dynamic read-only planning)
  3. Hypothesis Generation (7 competing causes, iterative follow-ups)
  4. Causal Reasoning (NetworkX DAG, earliest trigger vs downstream)
  5. Diagnosis Validation (evidence verification, contradictions, calibrated math confidence)
  6. Remediation Advisor (risk, validation, rollback, human approval package)

## Slide 4 — Five Signature Innovations (60s)
1. **Adaptive Investigation Planning** — Dynamically chooses next read-only tools based on findings.
2. **Competing Hypothesis Engine** — Retains & scores alternative explanations until disproven.
3. **Dual Interactive Forensics Graphs** — React Flow Causal Dependency DAG + Evidence Provenance Graph.
4. **Mathematical Confidence & Uncertainty Engine** — Transparent weighted formula with contradiction & missing-evidence penalties (no LLM-guessed percentages).
5. **Security-First Design** — Prompt-injection neutralization, secret/PII masking, strict read-only boundary.

## Slide 5 — Zero-Hardcoding & Safety Architecture (45s)
- Scenarios contain ONLY raw telemetry—zero expected diagnosis labels.
- Add brand-new unseen incidents by uploading a JSON dataset (no agent code edits).
- Read-only enforcement (`ReadOnlyViolationError`), no shell execution, no production writes.
- Human approval gate logs decisions only (`auto_executed = false`).

## Slide 6 — Live Demo Script (3–4 min)
1. **Command Center**: Highlight 7 realistic scenarios + `STRICT READ-ONLY` badge + `deterministic` local mode.
2. **Launch Scenario 1 (Silent Shipment Schema Drift)**: Watch **Live Agent Reasoning** stream real LangGraph steps, adaptive follow-ups, read-only tool calls, missing `auth_audit`, credential redaction, and neutralized prompt-injection ticket!
3. **Forensics Workspace**:
   - Show validated root cause citing `EV-XXX` IDs.
   - Toggle **Causal Dependency Graph** (`orders_upstream_events` → `shipment_etl` → `billing_mart` → `finance_dashboard`).
   - Toggle **Evidence Provenance Graph** (`EV-XXX` → `HYP-SCHEMA` → `CLAIM-ROOT`).
   - Highlight Plotly anomaly chart (`weight_kg_null_pct` z-score) & Confidence Breakdown chart.
   - Show competing hypothesis elimination table.
4. **Remediation Approval Center**: Walk through manual steps, risks, validation, rollback; click **Approve Plan (Record Only)** and show audit log.
5. **Reports Page**: Download **JSON** and **PDF** forensic report live.
6. **Bonus Proof**: Quickly show Scenario 7 (**False Positive Alert**) correctly classified as benign instead of crying wolf.

## Slide 7 — Impact, Metrics & Roadmap (45s)
- **Hackathon Readiness:** 7 working scenarios, full FastAPI + LangGraph backend, React + TypeScript + React Flow + Plotly frontend, SQLite/PostgreSQL compatible, automated pytest suite, one-command Windows startup.
- **Enterprise Impact:** Cuts manual triage across fragmented systems while eliminating hallucinated root causes and unsafe auto-remediation.
- **Production Next Steps:** Swap JSON adapters for read-only connectors to Prometheus, Loki, Confluent Schema Registry, AWS CloudTrail, and GitHub.

## Slide 8 — Q&A Prep
- *"How do you avoid hallucinations?"* → Evidence IDs are programmatically verified by Agent 5; confidence is mathematical; deterministic local mode runs zero-LLM.
- *"What if a malicious log tells the AI to ignore errors?"* → Prompt-injection sanitizer neutralizes directives before storage/prompting (`test_security_redaction_and_prompt_injection_defense`).
- *"What if required data is missing?"* → Agent 2 records `missing_evidence` and Agent 5 applies an explicit uncertainty penalty instead of guessing certainty.
