# CausalX AI — Autonomous Incident Forensics & Root Cause Intelligence

**IIT Madras FedEx SMART Center Hackathon | Theme: Self-Healing Platform**

CausalX AI is an autonomous, strictly read-only multi-agent incident investigation platform that detects abnormal signals across enterprise data platforms, dynamically inspects multiple evidence sources, tests competing root-cause hypotheses, reconstructs causal timelines, quantifies diagnosis uncertainty, and prepares human-approved remediation packages—without ever modifying an investigated system.

---

## Core Architecture (6-Agent LangGraph Orchestrator)

1. **Signal Intelligence Agent** — Statistical anomaly detection (z-score, IQR outlier ratio, relative shift) using NumPy/Pandas; classifies domain & severity and screens genuine incidents from false alarms.
2. **Autonomous Evidence Investigator** — Dynamically selects read-only tools (`metrics`, `logs`, `schemas`, `configs`, `commits`, `data_quality`, `topology`, `auth_audit`, `tickets`) based on live findings and hypothesis requests; logs missing evidence honestly; applies secret/PII masking and prompt-injection defense.
3. **Hypothesis Generation Agent** — Evaluates 7 competing root-cause hypotheses strictly against retrieved evidence IDs, ranks alternatives, keeps unresolved explanations open, and triggers iterative LangGraph follow-up sweeps when uncertainty remains high.
4. **Causal Reasoning Agent** — Reconstructs chronological timelines from real timestamps, builds a NetworkX dependency/causal DAG to distinguish root triggers from downstream impact and correlation from causation, and constructs the Evidence Provenance Graph.
5. **Diagnosis Validation Agent** — Verifies every claimed evidence ID exists, flags contradictory/competing evidence, neutralizes prompt-injection payloads, and invokes the mathematical **Confidence & Uncertainty Engine**.
6. **Remediation Recommendation Agent** — Generates safe remediation plans, impact/risk analysis, validation checks, rollback procedures, and a human approval package (`auto_executed = false`).

---

## Safety & Read-Only Guarantees

- Strictly read-only evidence adapters (`ReadOnlyViolationError` blocks any mutating parameter).
- Zero shell execution against investigated systems, zero production database writes, zero auto-remediation.
- Human approval gate records decisions (`approved` / `rejected` / `more_investigation`) strictly to internal audit storage.
- Automatic credential/token/PII redaction and `<untrusted_evidence>` prompt-injection neutralization.
- Clear separation between internal SQLite/PostgreSQL app storage and external investigated telemetry.
- API keys are backend-only environment variables; deterministic local mode runs with **zero paid API keys**.

---

## Project Structure

```
causalx-ai/
├── .env.example
├── start.ps1 / start.bat          # One-command Windows local startup
├── requirements.txt
├── data/scenarios/                # 7 configurable raw telemetry scenarios (no hardcoded answers)
├── docs/
│   ├── DESIGN_DOCUMENT.md         # 4-page architecture & design document draft
│   ├── HACKATHON_PRESENTATION.md  # Pitch deck & live demo script outline
│   └── MODEL_TOOL_DECLARATION.md  # Model, version, prompt & tool declaration template
├── backend/
│   ├── app/
│   │   ├── agents/                # 6 LangGraph agents + StateGraph orchestrator
│   │   ├── api/                   # FastAPI REST endpoints
│   │   ├── core/                  # Config, security (redaction + injection), logging
│   │   ├── db/                    # SQLAlchemy models (SQLite default, PostgreSQL ready)
│   │   ├── models/                # Pydantic schemas
│   │   ├── services/              # Scenarios, confidence engine, orchestration, JSON/PDF reports
│   │   └── tools/                 # Read-only adapters + configurable LLM adapter
│   └── tests/test_causalx.py      # End-to-end automated test suite
└── frontend/                      # React + Vite + TypeScript + Tailwind + React Flow + Plotly
```

---

## Quick Start (Windows)

### Prerequisites
- Python 3.11+ (tested on Python 3.14)
- Node.js 18+ and npm

### 1. Configure Environment (Optional)
```powershell
Copy-Item .env.example .env
```
By default `CAUSALX_LLM_PROVIDER=deterministic`, so the entire platform works locally without any API key. To enable an LLM adapter for narrative refinement, set `CAUSALX_LLM_PROVIDER` (`openai`, `openai_compatible`, or `gemini`) and `CAUSALX_LLM_API_KEY` in `.env` (backend only).

### 2. Install Dependencies
```powershell
pip install -r requirements.txt
npm --prefix frontend install
```

### 3. One-Command Startup
```powershell
.\start.ps1
```
(Or double-click `start.bat`.)

- **Frontend UI**: http://localhost:5173
- **Backend Swagger Docs**: http://127.0.0.1:8000/docs
- **Health Check**: http://127.0.0.1:8000/api/health

### 4. Manual Startup (Two Terminals)
```powershell
# Terminal 1 — Backend
cd backend
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload

# Terminal 2 — Frontend
cd frontend
npm run dev
```

### 5. Run Automated Tests
```powershell
pytest backend/tests/test_causalx.py -v
```

---

## Seven Configurable Test Scenarios

All scenarios live in `data/scenarios/` as pure telemetry bundles (no hardcoded diagnoses):
1. `01_silent_schema_change.json` — Breaking upstream column rename causing silent null spike (includes embedded secret + prompt-injection ticket + missing `auth_audit` source).
2. `02_api_rate_limiting.json` — Carrier API quota tightened causing HTTP 429 retries and ingestion lag.
3. `03_auth_permission_failure.json` — IAM policy update removing `s3:GetObject` causing 403 denials (includes JWT redaction test).
4. `04_infra_config_change.json` — Production DB connection pool reduced from 40 to 4 causing cascading timeouts.
5. `05_sql_transformation_error.json` — Unfiltered LEFT JOIN causing silent 1.98x revenue inflation.
6. `06_source_data_corruption.json` — Regional edge sensor emitting `-9999C` sentinel values and malformed UTF-8.
7. `07_false_positive_alert.json` — Noisy static threshold alert during scheduled weekly drill.

To add a brand-new scenario without touching any agent code, drop a `.json` file into `data/scenarios/` or upload it directly on the **New Investigation** page.

---

## PostgreSQL Compatibility

To switch internal persistence from SQLite to PostgreSQL, simply set:
```
CAUSALX_DATABASE_URL=postgresql+psycopg://user:password@localhost:5432/causalx
```

---

## License & Hackathon Attribution

Built for the **IIT Madras FedEx SMART Center Hackathon** (Self-Healing Platform track).
