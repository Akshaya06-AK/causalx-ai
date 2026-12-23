import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Database,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import { api } from '../api/client';
import type { AgentEvent, DiagnosisResponse, IncidentSummary } from '../types';
import { StatusBadge } from '../components/StatusBadge';

const AGENTS_ORDER = [
  'Signal Intelligence Agent',
  'Autonomous Evidence Investigator',
  'Hypothesis Generation Agent',
  'Causal Reasoning Agent',
  'Diagnosis Validation Agent',
  'Remediation Recommendation Agent',
];

export const LiveReasoningPage: React.FC = () => {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [incidents, setIncidents] = useState<IncidentSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string>(params.get('id') || '');
  const [incident, setIncident] = useState<IncidentSummary | null>(null);
  const [events, setEvents] = useState<AgentEvent[]>([]);
  const [diagnosis, setDiagnosis] = useState<DiagnosisResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.listIncidents().then((list) => {
      setIncidents(list);
      const qid = params.get('id');
      if (qid) setSelectedId(qid);
      else if (list.length > 0 && !selectedId) {
        setSelectedId(list[0].incident_id);
        setParams({ id: list[0].incident_id });
      }
    }).catch((e) => setError(e instanceof Error ? e.message : 'Unable to load incidents'));
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;
    let timer: number | undefined;

    const poll = async () => {
      try {
        const [inc, evs] = await Promise.all([api.getIncident(selectedId), api.getEvents(selectedId)]);
        if (cancelled) return;
        setIncident(inc);
        setEvents(evs);
        if (['diagnosed', 'false_positive', 'inconclusive', 'insufficient_evidence'].includes(inc.status)) {
          try {
            const d = await api.getDiagnosis(selectedId);
            if (!cancelled) setDiagnosis(d);
          } catch {
            // not ready yet
          }
        } else if (['created', 'queued', 'investigating'].includes(inc.status)) {
          setDiagnosis(null);
          timer = window.setTimeout(poll, 700);
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Polling error');
      }
    };

    poll();
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [selectedId]);

  const completedAgents = new Set(events.map((e) => e.agent_name));
  const latestEvent = events[events.length - 1];
  const progressPct = Math.min(100, Math.round((completedAgents.size / AGENTS_ORDER.length) * 100));

  const allToolCalls = events.flatMap((e) => e.tool_calls || []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0b1f3a] flex items-center gap-2">
            <Activity className="h-6 w-6 text-blue-700" />
            Live Agent Reasoning
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Real execution events streamed from the LangGraph state machine (zero fake progress).
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <select
            value={selectedId}
            onChange={(e) => {
              setSelectedId(e.target.value);
              setParams({ id: e.target.value });
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono font-semibold text-slate-800"
          >
            {incidents.map((i) => (
              <option key={i.incident_id} value={i.incident_id}>
                {i.incident_id} — {i.status}
              </option>
            ))}
          </select>
          {diagnosis && (
            <button
              onClick={() => navigate(`/forensics?id=${encodeURIComponent(selectedId)}`)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0b1f3a] px-4 py-2 text-xs font-semibold text-white hover:bg-[#112d52] cursor-pointer"
            >
              Open Forensics Workspace <ArrowRight className="h-3.5 w-3.5 text-cyan-300" />
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}

      {incident && (
        <div className="panel-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-bold text-blue-700">{incident.incident_id}</span>
                <StatusBadge value={incident.status} />
                <StatusBadge value={incident.severity} />
              </div>
              <h2 className="text-base font-bold text-[#0b1f3a] mt-1">{incident.title}</h2>
            </div>
            <div className="text-right">
              <div className="text-[11px] uppercase text-slate-500 font-semibold">Agent Pipeline Progress</div>
              <div className="text-lg font-bold text-[#0b1f3a]">
                {completedAgents.size} / {AGENTS_ORDER.length} agents ({progressPct}%)
              </div>
            </div>
          </div>

          <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-[#0b1f3a] via-[#1d4ed8] to-[#0891b2] transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2">
            {AGENTS_ORDER.map((agent) => {
              const done = completedAgents.has(agent);
              const isCurrent = latestEvent?.agent_name === agent && ['investigating', 'queued'].includes(incident.status);
              return (
                <div
                  key={agent}
                  className={`rounded-lg border px-2.5 py-2 text-[11px] ${
                    done
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : isCurrent
                      ? 'bg-blue-50 border-blue-300 text-blue-800'
                      : 'bg-slate-50 border-slate-200 text-slate-500'
                  }`}
                >
                  <div className="flex items-center gap-1 font-semibold">
                    <CheckCircle2 className={`h-3.5 w-3.5 shrink-0 ${done ? 'text-emerald-600' : 'text-slate-300'}`} />
                    <span className="truncate">{agent.replace(' Agent', '')}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Real Event Stream */}
        <div className="lg:col-span-2 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
            Execution Reasoning Trace ({events.length} step(s))
          </h3>
          {events.length === 0 ? (
            <div className="panel-card p-8 text-center text-sm text-slate-500">
              Waiting for LangGraph backend events...
            </div>
          ) : (
            <div className="space-y-3">
              {events.map((ev) => (
                <div key={`${ev.seq}-${ev.agent_name}`} className="panel-card p-4 border-l-4 border-l-blue-600">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-[#0b1f3a] px-1.5 py-0.5 text-[10px] font-mono text-white">
                        #{ev.seq}
                      </span>
                      <span className="text-sm font-bold text-[#0b1f3a]">{ev.agent_name}</span>
                      <span className="text-[11px] font-mono text-cyan-700 bg-cyan-50 border border-cyan-200 px-1.5 py-0.5 rounded">
                        {ev.phase}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono text-slate-400">
                      {new Date(ev.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                  <div className="text-xs font-semibold text-slate-700 mb-1">{ev.action}</div>
                  <p className="text-xs text-slate-600 leading-relaxed">{ev.summary}</p>
                  {ev.evidence_ids.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-2.5">
                      {ev.evidence_ids.map((eid) => (
                        <span
                          key={eid}
                          className="rounded bg-slate-100 border border-slate-200 px-1.5 py-0.5 text-[10px] font-mono text-slate-700"
                        >
                          {eid}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right Column: Read-Only Tool History + Missing Evidence + Security */}
        <div className="space-y-4">
          {diagnosis?.security_summary && (
            <div className="panel-card p-4 bg-slate-50/70">
              <div className="flex items-center gap-2 text-xs font-bold uppercase text-[#0b1f3a] mb-2">
                <ShieldAlert className="h-4 w-4 text-emerald-700" />
                Prompt Injection & PII Shield
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="bg-white rounded border border-slate-200 p-2">
                  <div className="text-slate-500 text-[10px]">Redactions</div>
                  <div className="font-bold text-slate-900">{diagnosis.security_summary.total_redactions ?? 0}</div>
                </div>
                <div className="bg-white rounded border border-slate-200 p-2">
                  <div className="text-slate-500 text-[10px]">Neutralized</div>
                  <div className="font-bold text-amber-700">
                    {diagnosis.security_summary.prompt_injections_neutralized ?? 0}
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="panel-card p-4">
            <div className="flex items-center gap-2 text-xs font-bold uppercase text-[#0b1f3a] mb-3">
              <Wrench className="h-4 w-4 text-blue-700" />
              Read-Only Tool Calls ({allToolCalls.length})
            </div>
            <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
              {allToolCalls.map((tc) => (
                <div key={tc.call_id} className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-[#0b1f3a]">{tc.tool_name}</span>
                    <StatusBadge value={tc.status === 'success' ? 'diagnosed' : tc.status} />
                  </div>
                  <div className="text-slate-500 mt-1 flex items-center justify-between font-mono text-[10px]">
                    <span>
                      <Database className="inline h-3 w-3 mr-0.5" />
                      {tc.records_returned} records
                    </span>
                    <span>{tc.duration_ms.toFixed(1)} ms</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {diagnosis && (
            <div className="panel-card p-4">
              <div className="flex items-center gap-2 text-xs font-bold uppercase text-[#0b1f3a] mb-2">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                Missing Evidence ({diagnosis.missing_evidence.length})
              </div>
              {diagnosis.missing_evidence.length === 0 ? (
                <p className="text-xs text-emerald-700">All planned evidence sources responded.</p>
              ) : (
                <ul className="space-y-2 text-xs text-slate-600">
                  {diagnosis.missing_evidence.map((m) => (
                    <li key={m.source_type} className="rounded bg-amber-50 border border-amber-200 p-2">
                      <span className="font-mono font-bold text-amber-800">{m.source_type}:</span> {m.reason}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
