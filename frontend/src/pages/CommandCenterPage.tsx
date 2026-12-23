import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Play, PlusCircle, RefreshCw, ShieldCheck, Layers } from 'lucide-react';
import { api } from '../api/client';
import type { IncidentSummary, ScenarioSummary } from '../types';
import { StatusBadge } from '../components/StatusBadge';

export const CommandCenterPage: React.FC = () => {
  const navigate = useNavigate();
  const [incidents, setIncidents] = useState<IncidentSummary[]>([]);
  const [scenarios, setScenarios] = useState<ScenarioSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [launchingId, setLaunchingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const [incData, scData] = await Promise.all([api.listIncidents(), api.listScenarios()]);
      setIncidents(incData);
      setScenarios(scData);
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

  const activeCount = incidents.filter((i) => ['queued', 'investigating'].includes(i.status)).length;
  const diagnosedCount = incidents.filter((i) => i.status === 'diagnosed' || i.status === 'false_positive').length;
  const pendingApprovals = incidents.filter(
    (i) => (i.status === 'diagnosed' || i.status === 'false_positive') && i.approval_status === 'pending',
  ).length;

  const categories = Array.from(new Set(scenarios.map((s) => s.suggested_category)));

  return (
    <div className="space-y-6">
      {/* Focus Hero */}
      <div className="panel-card p-6 bg-white border-l-4 border-l-[#1d4ed8]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <div className="text-[11px] font-semibold uppercase tracking-widest text-cyan-700 mb-1">
              Autonomous Multi-Agent Forensics Engine
            </div>
            <h1 className="text-2xl font-bold text-[#0b1f3a] tracking-tight">
              Investigation Command Center
            </h1>
            <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
              Six coordinated LangGraph agents autonomously verify abnormal signals, inspect read-only
              evidence sources, test competing root-cause hypotheses, reconstruct causal timelines, and
              deliver calibrated diagnoses for human-approved remediation.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              onClick={loadAll}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
            <button
              onClick={() => navigate('/new')}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0b1f3a] px-4 py-2 text-sm font-semibold text-white hover:bg-[#112d52] shadow-sm cursor-pointer"
            >
              <PlusCircle className="h-4 w-4 text-cyan-300" />
              Start New Investigation
            </button>
          </div>
        </div>

        {/* Focused Agent Status Strip */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-5 pt-5 border-t border-slate-100">
          <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-4 py-3">
            <div className="text-[11px] font-medium text-slate-500 uppercase">Active Investigations</div>
            <div className="text-xl font-bold text-[#1d4ed8] mt-0.5">{activeCount}</div>
          </div>
          <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-4 py-3">
            <div className="text-[11px] font-medium text-slate-500 uppercase">Completed Diagnoses</div>
            <div className="text-xl font-bold text-[#0b1f3a] mt-0.5">{diagnosedCount}</div>
          </div>
          <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-4 py-3">
            <div className="text-[11px] font-medium text-slate-500 uppercase">Pending Human Approval</div>
            <div className="text-xl font-bold text-amber-700 mt-0.5">{pendingApprovals}</div>
          </div>
          <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-4 py-3">
            <div className="text-[11px] font-medium text-slate-500 uppercase">Incident Domains</div>
            <div className="text-xl font-bold text-cyan-700 mt-0.5">{categories.length}</div>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* Configurable Scenarios Launcher */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-[#0b1f3a] uppercase tracking-wider flex items-center gap-2">
            <Layers className="h-4 w-4 text-cyan-700" />
            Configurable Test Environments (Evidence Only — Zero Hardcoded Answers)
          </h2>
          <span className="text-xs text-slate-500">{scenarios.length} ready scenarios</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {scenarios.map((sc) => (
            <div
              key={sc.scenario_id}
              className="panel-card p-4 flex flex-col justify-between hover:border-blue-300 transition-colors"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <StatusBadge value={sc.severity} />
                  <span className="text-[11px] font-mono text-slate-500">
                    {sc.available_sources.length} sources
                  </span>
                </div>
                <h3 className="text-sm font-bold text-[#0b1f3a]">{sc.name}</h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed line-clamp-2">
                  {sc.description}
                </p>
                <div className="flex flex-wrap gap-1 mt-2.5">
                  {sc.available_sources.slice(0, 5).map((src) => (
                    <span
                      key={src}
                      className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-mono text-slate-600"
                    >
                      {src}
                    </span>
                  ))}
                  {sc.missing_sources.length > 0 && (
                    <span className="rounded bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[10px] font-mono text-amber-700">
                      missing: {sc.missing_sources.join(', ')}
                    </span>
                  )}
                </div>
              </div>

              <button
                onClick={() => quickLaunchScenario(sc)}
                disabled={launchingId === sc.scenario_id}
                className="mt-4 w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
              >
                <Play className="h-3.5 w-3.5" />
                {launchingId === sc.scenario_id ? 'Starting Agents...' : 'Run Autonomous Investigation'}
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Investigation Execution History */}
      <div className="panel-card overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
          <h2 className="text-sm font-bold text-[#0b1f3a] flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-blue-700" />
            Investigation Execution History
          </h2>
          <span className="text-xs text-slate-500">{incidents.length} recorded run(s)</span>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading investigations...</div>
        ) : incidents.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm text-slate-600">No investigations executed yet.</p>
            <p className="text-xs text-slate-400 mt-1">
              Launch any configurable scenario above or start a custom investigation.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 text-left font-semibold">Incident ID</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Signal Title</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Status</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Diagnosed Type</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Confidence</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Approval</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Workspace</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {incidents.map((inc) => (
                  <tr key={inc.incident_id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-[#0b1f3a]">
                      {inc.incident_id}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{inc.title}</div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        {inc.scenario_id || 'custom'} • {inc.reasoning_mode}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge value={inc.status} />
                    </td>
                    <td className="px-4 py-3 text-xs font-mono text-slate-700">
                      {inc.incident_type || '—'}
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold text-slate-800">
                      {inc.confidence != null ? `${(inc.confidence * 100).toFixed(1)}%` : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge value={inc.approval_status} />
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                      <button
                        onClick={() => navigate(`/live?id=${encodeURIComponent(inc.incident_id)}`)}
                        className="text-xs font-semibold text-slate-600 hover:text-[#0b1f3a] cursor-pointer"
                      >
                        Reasoning
                      </button>
                      <button
                        onClick={() => navigate(`/forensics?id=${encodeURIComponent(inc.incident_id)}`)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-900 cursor-pointer"
                      >
                        Forensics <ArrowRight className="h-3 w-3" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
