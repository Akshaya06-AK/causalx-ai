import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Clock3,
  FileText,
  History,
  Layers,
  Play,
  PlusCircle,
  RefreshCw,
  Server,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../api/client';
import type { AuditLogEntry, HealthResponse, IncidentSummary, ScenarioSummary } from '../types';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../contexts/AuthContext';

const ACTION_LABELS: Record<string, string> = {
  incident_created: 'Incident created',
  investigation_started: 'Investigation started',
  investigation_completed: 'Diagnosis completed',
  approval_submitted: 'Human decision recorded',
  report_downloaded_json: 'JSON report exported',
  report_downloaded_pdf: 'PDF report exported',
};

export const CommandCenterPage: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const healthRef = useRef<HTMLDivElement>(null);

  const [incidents, setIncidents] = useState<IncidentSummary[]>([]);
  const [scenarios, setScenarios] = useState<ScenarioSummary[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [launchingId, setLaunchingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const [incData, scData, healthData, logsData] = await Promise.all([
        api.listIncidents(100),
        api.listScenarios(),
        api.health().catch(() => null),
        api.listAuditLogs(8).catch(() => [] as AuditLogEntry[]),
      ]);
      setIncidents(incData);
      setScenarios(scData);
      setHealth(healthData);
      setAuditLogs(logsData);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to reach CausalX AI backend');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const quickLaunchScenario = async (sc: ScenarioSummary) => {
    setLaunchingId(sc.scenario_id);
    setError(null);
    try {
      const inc = await api.createIncident({
        title: sc.signal_title,
        description: sc.description,
        category: sc.suggested_category,
        severity: sc.severity,
        scenario_id: sc.scenario_id,
      });
      await api.startInvestigation(inc.incident_id, false);
      navigate(`/live?id=${encodeURIComponent(inc.incident_id)}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to start investigation');
    } finally {
      setLaunchingId(null);
    }
  };

  const activeIncidents = incidents.filter((i) => ['queued', 'investigating'].includes(i.status));
  const diagnosedCount = incidents.filter((i) => i.status === 'diagnosed' || i.status === 'false_positive').length;
  const pendingApprovalItems = incidents.filter(
    (i) =>
      ['diagnosed', 'false_positive', 'inconclusive', 'insufficient_evidence'].includes(i.status) &&
      i.approval_status === 'pending',
  );
  const categories = Array.from(new Set(scenarios.map((s) => s.suggested_category)));
  const recentHistory = incidents.slice(0, 5);

  const kpis = [
    {
      label: 'Active Investigations',
      value: activeIncidents.length,
      sub: activeIncidents.length > 0 ? 'Currently running' : 'Idle — ready',
      icon: Activity,
      chip: 'bg-[#EAF3FF] border-[#CFE0FB] text-[#3977D5]',
    },
    {
      label: 'Completed Diagnoses',
      value: diagnosedCount,
      sub: `${incidents.length} total recorded`,
      icon: CheckCircle2,
      chip: 'bg-[#E8F7F1] border-[#BFE4D4] text-[#2D9A72]',
    },
    {
      label: 'Pending Approvals',
      value: pendingApprovalItems.length,
      sub: pendingApprovalItems.length > 0 ? 'Awaiting human review' : 'All reviewed',
      icon: Clock3,
      chip: 'bg-[#FFF7DF] border-[#EEDBA3] text-[#B88B22]',
    },
    {
      label: 'Incident Domains',
      value: categories.length,
      sub: `${scenarios.length} ready scenarios`,
      icon: Layers,
      chip: 'bg-[#F1ECFF] border-[#DCD2F8] text-[#7254C7]',
    },
  ];

  const scrollToSystemStatus = () => {
    healthRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  return (
    <div className="space-y-4">
      {/* Welcome & Quick Actions Header */}
      <section className="panel-card p-5 border-l-4 border-l-[#3977D5]">
        <div className="flex flex-col gap-3.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="inline-flex items-center rounded-full bg-[#EAF3FF] border border-[#CFE0FB] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#1F4F9E] mb-1.5">
              Autonomous Multi-Agent Incident Intelligence
            </div>
            <h1 className="text-[22px] font-bold text-[#172B4D] tracking-tight leading-snug">
              Welcome back, {user?.name || 'Reviewer'}
            </h1>
            <p className="text-[13.5px] text-[#526579] mt-1 leading-relaxed max-w-2xl">
              Monitor live agent investigations, review pending human approvals, explore causal forensics, and export verified incident reports.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              onClick={() => navigate('/new')}
              className="h-9 inline-flex items-center gap-1.5 rounded-lg bg-[#3977D5] px-3.5 text-xs font-semibold text-white hover:bg-[#2F66BC] shadow-sm transition-colors cursor-pointer"
            >
              <PlusCircle className="h-3.5 w-3.5 shrink-0" />
              New Investigation
            </button>
            <button
              onClick={() => navigate('/history')}
              className="h-9 inline-flex items-center gap-1.5 rounded-lg border border-[#D8EAE1] bg-[#FFFFFF] px-3 text-xs font-semibold text-[#172B4D] hover:bg-[#F3FBF7] transition-colors cursor-pointer"
            >
              <History className="h-3.5 w-3.5 text-[#3977D5] shrink-0" />
              View History
            </button>
            <button
              onClick={() => navigate('/reports')}
              className="h-9 inline-flex items-center gap-1.5 rounded-lg border border-[#D8EAE1] bg-[#FFFFFF] px-3 text-xs font-semibold text-[#172B4D] hover:bg-[#F3FBF7] transition-colors cursor-pointer"
            >
              <FileText className="h-3.5 w-3.5 text-[#7254C7] shrink-0" />
              View Reports
            </button>
            <button
              onClick={scrollToSystemStatus}
              className="h-9 inline-flex items-center gap-1.5 rounded-lg border border-[#D8EAE1] bg-[#F3FBF7] px-3 text-xs font-semibold text-[#166047] hover:bg-[#DFF2EA] transition-colors cursor-pointer"
            >
              <Server className="h-3.5 w-3.5 shrink-0" />
              System Status
            </button>
          </div>
        </div>
      </section>

      {error && (
        <div className="rounded-[10px] border border-[#F0C6D4] bg-[#FCECF1] px-4 py-2.5 text-xs font-medium text-[#912C4E] flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            onClick={loadAll}
            className="font-semibold underline hover:no-underline cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Balanced 4-Card KPI Row */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div key={kpi.label} className="panel-card p-4 flex items-center justify-between gap-3 h-full">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-[#526579] leading-tight">
                  {kpi.label}
                </div>
                <div className="text-2xl font-bold text-[#172B4D] tabular-nums leading-tight mt-1">
                  {kpi.value}
                </div>
                <div className="text-[11px] text-[#526579] mt-0.5 truncate">{kpi.sub}</div>
              </div>
              <div
                className={`h-10 w-10 shrink-0 rounded-[10px] border flex items-center justify-center ${kpi.chip}`}
              >
                <Icon className="h-5 w-5" />
              </div>
            </div>
          );
        })}
      </section>

      {/* Main Grid: Compact Evaluation History + Consistent Overview Panels */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
        {/* Compact Evaluation History (Latest 5 Only) */}
        <div className="lg:col-span-2 panel-card overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-[#D8EAE1] bg-[#F3FBF7] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[13px] font-bold uppercase tracking-wider text-[#172B4D] flex items-center gap-2">
                <History className="h-4 w-4 text-[#3977D5] shrink-0" />
                Investigation Evaluation History
              </h2>
              <p className="text-[11px] text-[#526579] mt-0.5 tabular-nums">
                Showing latest {recentHistory.length} of {incidents.length} recorded run(s)
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={loadAll}
                className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[#D8EAE1] bg-[#FFFFFF] text-[#526579] hover:text-[#172B4D] hover:bg-[#E8F7F1] transition-colors cursor-pointer"
                title="Refresh dashboard"
                aria-label="Refresh dashboard"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={() => navigate('/history')}
                className="h-8 inline-flex items-center gap-1.5 rounded-lg bg-[#EAF3FF] border border-[#CFE0FB] px-3 text-xs font-semibold text-[#1F4F9E] hover:bg-[#3977D5] hover:text-white hover:border-[#3977D5] transition-colors cursor-pointer"
              >
                View All History
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-x-auto">
            {loading ? (
              <div className="p-10 text-center text-sm text-[#526579]">Loading recent investigations...</div>
            ) : recentHistory.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm font-medium text-[#172B4D]">No investigations executed yet.</p>
                <p className="text-xs text-[#526579] mt-1">
                  Launch a test scenario below or start a new custom investigation.
                </p>
              </div>
            ) : (
              <table className="w-full text-xs">
                <thead className="bg-[#F3FBF7]/60 text-[10.5px] uppercase tracking-wider text-[#526579] border-b border-[#D8EAE1]">
                  <tr>
                    <th className="px-4 py-2.5 text-left font-semibold whitespace-nowrap">ID</th>
                    <th className="px-4 py-2.5 text-left font-semibold min-w-[170px]">Title</th>
                    <th className="px-4 py-2.5 text-left font-semibold whitespace-nowrap">Severity</th>
                    <th className="px-4 py-2.5 text-left font-semibold whitespace-nowrap">Diagnosis</th>
                    <th className="px-4 py-2.5 text-right font-semibold whitespace-nowrap">Conf.</th>
                    <th className="px-4 py-2.5 text-left font-semibold whitespace-nowrap">Status</th>
                    <th className="px-4 py-2.5 text-right font-semibold whitespace-nowrap">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D8EAE1]/75">
                  {recentHistory.map((inc) => {
                    const targetUrl = ['diagnosed', 'false_positive', 'inconclusive', 'insufficient_evidence'].includes(
                      inc.status,
                    )
                      ? `/forensics?id=${encodeURIComponent(inc.incident_id)}`
                      : `/live?id=${encodeURIComponent(inc.incident_id)}`;
                    return (
                      <tr key={inc.incident_id} className="hover:bg-[#F3FBF7]/75 transition-colors">
                        <td className="px-4 py-3 font-mono font-semibold text-[#172B4D] whitespace-nowrap">
                          {inc.incident_id}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-[#172B4D] truncate max-w-[210px]">{inc.title}</div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <StatusBadge value={inc.severity} />
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-[#526579] whitespace-nowrap">
                          {inc.incident_type || '—'}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-[#172B4D] tabular-nums whitespace-nowrap">
                          {inc.confidence != null ? `${(inc.confidence * 100).toFixed(1)}%` : '—'}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <StatusBadge value={inc.status} />
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <button
                            onClick={() => navigate(targetUrl)}
                            className="h-8 inline-flex items-center gap-1 rounded-md border border-[#D8EAE1] bg-[#FFFFFF] px-2.5 text-[11px] font-semibold text-[#3977D5] hover:bg-[#EAF3FF] hover:border-[#CFE0FB] transition-colors cursor-pointer"
                          >
                            Details <ArrowRight className="h-3 w-3" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Right Stack: Attention Summary & System Health (identical card headers) */}
        <div className="flex flex-col gap-4">
          <div className="panel-card overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#D8EAE1] bg-[#F3FBF7]">
              <h2 className="text-[13px] font-bold uppercase tracking-wider text-[#172B4D] flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#2D9A72] shrink-0" />
                Attention Summary
              </h2>
            </div>
            <div className="p-4 space-y-2.5">
              <button
                onClick={() =>
                  navigate(
                    activeIncidents[0] ? `/live?id=${encodeURIComponent(activeIncidents[0].incident_id)}` : '/live',
                  )
                }
                className="w-full panel-soft p-3 flex items-center justify-between gap-2 text-left hover:border-[#B7D7C8] transition-colors cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#172B4D]">Active Investigations</div>
                  <div className="text-[11px] text-[#526579] truncate">
                    {activeIncidents.length > 0
                      ? `${activeIncidents[0].incident_id} running now`
                      : 'No running investigations'}
                  </div>
                </div>
                <span className="h-7 min-w-[28px] px-2 rounded-lg bg-[#EAF3FF] border border-[#CFE0FB] text-xs font-bold text-[#1F4F9E] flex items-center justify-center tabular-nums">
                  {activeIncidents.length}
                </span>
              </button>

              <button
                onClick={() =>
                  navigate(
                    pendingApprovalItems[0]
                      ? `/approvals?id=${encodeURIComponent(pendingApprovalItems[0].incident_id)}`
                      : '/approvals',
                  )
                }
                className="w-full panel-soft p-3 flex items-center justify-between gap-2 text-left hover:border-[#B7D7C8] transition-colors cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#172B4D]">Pending Human Approvals</div>
                  <div className="text-[11px] text-[#526579] truncate">
                    {pendingApprovalItems.length > 0
                      ? `${pendingApprovalItems[0].incident_id} awaiting sign-off`
                      : 'No approvals pending'}
                  </div>
                </div>
                <span className="h-7 min-w-[28px] px-2 rounded-lg bg-[#FFF7DF] border border-[#EEDBA3] text-xs font-bold text-[#7E5C10] flex items-center justify-center tabular-nums">
                  {pendingApprovalItems.length}
                </span>
              </button>
            </div>
          </div>

          <div ref={healthRef} className="panel-card overflow-hidden flex-1 flex flex-col">
            <div className="px-5 py-3.5 border-b border-[#D8EAE1] bg-[#F3FBF7] flex items-center justify-between gap-2">
              <h2 className="text-[13px] font-bold uppercase tracking-wider text-[#172B4D] flex items-center gap-2">
                <Server className="h-4 w-4 text-[#3977D5] shrink-0" />
                System Health
              </h2>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold ${
                  health?.status === 'ok'
                    ? 'bg-[#E8F7F1] border-[#BFE4D4] text-[#166047]'
                    : 'bg-[#FCECF1] border-[#F0C6D4] text-[#912C4E]'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    health?.status === 'ok' ? 'bg-[#2D9A72]' : 'bg-[#C85078]'
                  }`}
                />
                {health?.status === 'ok' ? 'Connected' : 'Offline'}
              </span>
            </div>

            <div className="p-4 divide-y divide-[#D8EAE1]/70 text-xs flex-1 flex flex-col justify-center">
              <div className="flex items-center justify-between gap-2 pb-2">
                <span className="text-[#526579]">Reasoning Mode</span>
                <span className="font-mono font-semibold text-[#4E3299] bg-[#F1ECFF] border border-[#DCD2F8] rounded px-1.5 py-0.5 text-[10.5px]">
                  {health?.reasoning_mode || 'unavailable'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 py-2">
                <span className="text-[#526579]">Read-Only Guard</span>
                <span className="font-semibold text-[#166047]">
                  {health ? (health.strict_read_only ? 'Enabled' : 'Disabled') : '—'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 py-2">
                <span className="text-[#526579]">Secret / PII Redaction</span>
                <span className="font-semibold text-[#166047]">
                  {health ? (health.redact_sensitive_data ? 'Active' : 'Inactive') : '—'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 pt-2">
                <span className="text-[#526579]">Loaded Scenarios</span>
                <span className="font-mono font-semibold text-[#172B4D] tabular-nums">
                  {health ? health.scenarios_loaded : '—'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Lower Grid: Quick-Launch Scenarios + Real Recent Activity */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
        <div className="lg:col-span-2 panel-card overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-[#D8EAE1] bg-[#F3FBF7] flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[13px] font-bold uppercase tracking-wider text-[#172B4D] flex items-center gap-2">
              <Layers className="h-4 w-4 text-[#3977D5] shrink-0" />
              Quick-Launch Test Scenarios
            </h2>
            <button
              onClick={() => navigate('/new')}
              className="text-xs font-semibold text-[#3977D5] hover:text-[#1F4F9E] inline-flex items-center gap-1 cursor-pointer"
            >
              Custom JSON <ArrowRight className="h-3 w-3" />
            </button>
          </div>

          <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-3 items-stretch flex-1">
            {scenarios.map((sc) => (
              <div
                key={sc.scenario_id}
                className="panel-soft p-3.5 flex items-center justify-between gap-3 hover:border-[#B7D7C8] transition-colors h-full"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <StatusBadge value={sc.severity} />
                    <span className="text-[10.5px] font-mono text-[#526579] tabular-nums">
                      {sc.available_sources.length} sources
                    </span>
                  </div>
                  <div className="text-[13px] font-semibold text-[#172B4D] truncate">{sc.name}</div>
                  {sc.missing_sources.length > 0 && (
                    <div className="text-[10px] font-mono text-[#944A18] mt-0.5 truncate">
                      missing: {sc.missing_sources.join(', ')}
                    </div>
                  )}
                </div>

                <button
                  onClick={() => quickLaunchScenario(sc)}
                  disabled={launchingId === sc.scenario_id || user?.role === 'demo'}
                  title={user?.role === 'demo' ? 'Demo account is read-only' : undefined}
                  className="h-8 shrink-0 inline-flex items-center gap-1 rounded-lg bg-[#FFFFFF] border border-[#CFE0FB] px-3 text-[11.5px] font-semibold text-[#1F4F9E] hover:bg-[#3977D5] hover:text-white hover:border-[#3977D5] transition-colors disabled:opacity-45 cursor-pointer"
                >
                  <Play className="h-3 w-3" />
                  {launchingId === sc.scenario_id ? '...' : 'Run'}
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Real Recent Activity Feed (from /api/audit-logs) */}
        <div className="panel-card overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-[#D8EAE1] bg-[#F3FBF7] flex items-center justify-between gap-2">
            <h2 className="text-[13px] font-bold uppercase tracking-wider text-[#172B4D] flex items-center gap-2">
              <Activity className="h-4 w-4 text-[#2D9A72] shrink-0" />
              Recent Activity
            </h2>
            <span className="text-[10.5px] font-mono text-[#526579]">audit_logs</span>
          </div>

          <div className="p-4 flex-1 max-h-[340px] overflow-y-auto">
            {auditLogs.length === 0 ? (
              <div className="h-full flex items-center justify-center text-center text-xs text-[#526579] py-6">
                No audit events recorded yet. Run an investigation to populate activity.
              </div>
            ) : (
              <div className="space-y-2">
                {auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="panel-soft p-2.5 flex items-start justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-[#172B4D] truncate">
                        {ACTION_LABELS[log.action] || log.action.replace(/_/g, ' ')}
                      </div>
                      <div className="text-[10.5px] text-[#526579] font-mono truncate mt-0.5">
                        {log.incident_id ? (
                          <button
                            onClick={() => navigate(`/forensics?id=${encodeURIComponent(log.incident_id!)}`)}
                            className="text-[#3977D5] hover:underline cursor-pointer"
                          >
                            {log.incident_id}
                          </button>
                        ) : (
                          log.resource
                        )}{' '}
                        • {log.actor}
                      </div>
                    </div>
                    <span className="text-[10px] font-mono text-[#526579] whitespace-nowrap shrink-0 tabular-nums">
                      {new Date(log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
