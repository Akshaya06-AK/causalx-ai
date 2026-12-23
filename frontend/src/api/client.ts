import type {
  AgentEvent,
  ApprovalDecision,
  ApprovalRecord,
  DiagnosisResponse,
  EvidenceItem,
  HealthResponse,
  IncidentSummary,
  ScenarioSummary,
  SeverityLevel,
} from '../types';

const API_BASE = '/api';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(init?.headers || {}),
    },
    ...init,
  });
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      detail = err.detail || detail;
    } catch {
      // keep fallback
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () => request<HealthResponse>('/health'),
  listScenarios: () => request<ScenarioSummary[]>('/scenarios'),
  uploadScenario: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return request<ScenarioSummary>('/scenarios/upload', { method: 'POST', body: fd });
  },
  listIncidents: () => request<IncidentSummary[]>('/incidents'),
  getIncident: (id: string) => request<IncidentSummary>(`/incidents/${encodeURIComponent(id)}`),
  createIncident: (payload: {
    title: string;
    description: string;
    category: string;
    severity: SeverityLevel;
    scenario_id?: string | null;
    custom_dataset?: Record<string, unknown> | null;
  }) =>
    request<IncidentSummary>('/incidents', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  startInvestigation: (id: string, sync = false) =>
    request<{ incident_id: string; status: string; message: string }>(
      `/incidents/${encodeURIComponent(id)}/investigate${sync ? '?sync=true' : ''}`,
      { method: 'POST' },
    ),
  getEvents: (id: string) => request<AgentEvent[]>(`/incidents/${encodeURIComponent(id)}/events`),
  getEvidence: (id: string) => request<EvidenceItem[]>(`/incidents/${encodeURIComponent(id)}/evidence`),
  getDiagnosis: (id: string) => request<DiagnosisResponse>(`/incidents/${encodeURIComponent(id)}/diagnosis`),
  getApprovals: (id: string) => request<ApprovalRecord[]>(`/incidents/${encodeURIComponent(id)}/approvals`),
  submitApproval: (id: string, payload: { decision: ApprovalDecision; reviewer: string; comments: string }) =>
    request<ApprovalRecord>(`/incidents/${encodeURIComponent(id)}/approval`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  jsonReportUrl: (id: string) => `${API_BASE}/incidents/${encodeURIComponent(id)}/reports/json`,
  pdfReportUrl: (id: string) => `${API_BASE}/incidents/${encodeURIComponent(id)}/reports/pdf`,
};
