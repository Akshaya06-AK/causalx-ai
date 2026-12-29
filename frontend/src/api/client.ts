import type {
  AdminCreateUserPayload,
  AdminUpdateUserPayload,
  AgentEvent,
  ApprovalDecision,
  ApprovalRecord,
  AuditLogEntry,
  AuthSessionResponse,
  AuthUser,
  DiagnosisResponse,
  EvidenceItem,
  HealthResponse,
  IncidentSummary,
  ScenarioSummary,
  SeverityLevel,
} from '../types';

const API_BASE = '/api';
const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

let memoryCsrfToken = '';

export function setCsrfToken(token: string) {
  memoryCsrfToken = token || '';
}

function readCookie(name: string): string {
  if (typeof document === 'undefined') return '';
  const match = document.cookie.match(new RegExp(`(?:^|; )${name.replace(/([.$?*|{}()[\]\\/+^])/g, '\\$1')}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : '';
}

function getCsrfToken(): string {
  return readCookie('causalx_csrf') || memoryCsrfToken;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const method = (init?.method || 'GET').toUpperCase();
  const headers: Record<string, string> = {
    ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...((init?.headers as Record<string, string>) || {}),
  };

  if (MUTATING_METHODS.has(method) && path !== '/auth/login') {
    const csrf = getCsrfToken();
    if (csrf) headers['X-CSRF-Token'] = csrf;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    method,
    headers,
    credentials: 'include',
  });

  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      if (typeof err.detail === 'string') {
        detail = err.detail;
      } else if (Array.isArray(err.detail) && err.detail[0]?.msg) {
        detail = err.detail[0].msg;
      }
    } catch {
      // keep fallback
    }
    if (res.status === 401 && path !== '/auth/login' && path !== '/auth/me') {
      window.dispatchEvent(new CustomEvent('causalx:session-expired', { detail }));
    }
    throw new ApiError(detail, res.status);
  }
  return res.json() as Promise<T>;
}

export const api = {
  // Public
  health: () => request<HealthResponse>('/health'),

  // Auth
  login: async (email: string, password: string) => {
    const res = await request<AuthSessionResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setCsrfToken(res.csrf_token);
    return res;
  },
  me: async () => {
    const res = await request<AuthSessionResponse>('/auth/me');
    setCsrfToken(res.csrf_token);
    return res;
  },
  logout: async () => {
    const res = await request<{ status: string }>('/auth/logout', { method: 'POST' });
    setCsrfToken('');
    return res;
  },
  changePassword: (current_password: string, new_password: string) =>
    request<AuthUser>('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ current_password, new_password }),
    }),

  // Admin Account Management (admin role only)
  listUsers: () => request<AuthUser[]>('/admin/users'),
  createUser: (payload: AdminCreateUserPayload) =>
    request<AuthUser>('/admin/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateUser: (userId: number, payload: AdminUpdateUserPayload) =>
    request<AuthUser>(`/admin/users/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  resetUserPassword: (userId: number, temporary_password: string) =>
    request<AuthUser>(`/admin/users/${userId}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ temporary_password }),
    }),

  // Protected Platform APIs
  listScenarios: () => request<ScenarioSummary[]>('/scenarios'),
  uploadScenario: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return request<ScenarioSummary>('/scenarios/upload', { method: 'POST', body: fd });
  },
  listIncidents: (limit = 100) => request<IncidentSummary[]>(`/incidents?limit=${encodeURIComponent(limit)}`),
  listAuditLogs: (limit = 20) => request<AuditLogEntry[]>(`/audit-logs?limit=${encodeURIComponent(limit)}`),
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
