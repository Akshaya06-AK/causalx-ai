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
import { PageHeader } from '../components/PageHeader';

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
    api
      .listIncidents()
      .then((list) => {
        setIncidents(list);
        const qid = params.get('id');
        if (qid) setSelectedId(qid);
        else if (list.length > 0 && !selectedId) {
          setSelectedId(list[0].incident_id);
          setParams({ id: list[0].incident_id });
        }
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Unable to load incidents'));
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
    <div className="space-y-4">
      <PageHeader
        title="Live Agent Reasoning"
        subtitle="Real execution events streamed from the LangGraph state machine (zero fake progress)."
        icon={<Activity className="h-5 w-5" />}
        actions={
          <>
            <select
              value={selectedId}
              onChange={(e) => {
                setSelectedId(e.target.value);
                setParams({ id: e.target.value });
              }}
              className="control-input h-9 px-3 text-xs font-mono font-semibold"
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
                className="h-9 inline-flex items-center gap-1.5 rounded-lg bg-[#3977D5] px-4 text-xs font-semibold text-white hover:bg-[#2F66BC] shadow-sm transition-colors cursor-pointer"
              >
                Open Forensics Workspace <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </>
        }
      />

      {error && (
        <div className="rounded-[10px] border border-[#F0C6D4] bg-[#FCECF1] px-4 py-3 text-sm text-[#912C4E]">
          {error}
        </div>
      )}

      {incident && (
        <section className="panel-card p-5 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-bold text-[#3977D5]">{incident.incident_id}</span>
                <StatusBadge value={incident.status} />
                <StatusBadge value={incident.severity} />
              </div>
              <h2 className="text-base font-bold text-[#172B4D] mt-1.5 leading-snug">{incident.title}</h2>
            </div>
            <div className="sm:text-right shrink-0">
              <div className="text-[11px] uppercase tracking-wide text-[#526579] font-semibold">
                Agent Pipeline Progress
              </div>
              <div className="text-lg font-bold text-[#172B4D] tabular-nums">
                {completedAgents.size} / {AGENTS_ORDER.length} agents ({progressPct}%)
              </div>
            </div>
          </div>

          <div className="h-2 w-full bg-[#EAF3FF] border border-[#D8EAE1] rounded-full overflow-hidden">
            <div
              className="h-full bg-[#3977D5] transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5 items-stretch">
            {AGENTS_ORDER.map((agent, idx) => {
              const done = completedAgents.has(agent);
              const isCurrent =
                latestEvent?.agent_name === agent && ['investigating', 'queued'].includes(incident.status);
              return (
                <div
                  key={agent}
                  className={`rounded-[10px] border px-3 py-2.5 text-[11px] flex items-center gap-2 h-full ${
                    done
                      ? 'bg-[#E8F7F1] border-[#BFE4D4] text-[#166047]'
                      : isCurrent
                      ? 'bg-[#EAF3FF] border-[#CFE0FB] text-[#1F4F9E]'
                      : 'bg-[#F3FBF7] border-[#D8EAE1] text-[#526579]'
                  }`}
                >
                  <CheckCircle2
                    className={`h-3.5 w-3.5 shrink-0 ${
                      done ? 'text-[#2D9A72]' : isCurrent ? 'text-[#3977D5]' : 'text-[#B8D4C7]'
                    }`}
                  />
                  <span className="font-semibold leading-tight truncate">
                    {idx + 1}. {agent.replace(' Agent', '')}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        {/* Execution Event Stream */}
        <section className="lg:col-span-2 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#172B4D]">
              Execution Reasoning Trace ({events.length} step(s))
            </h3>
          </div>

          {events.length === 0 ? (
            <div className="panel-card p-10 text-center text-sm text-[#526579]">
              Waiting for LangGraph backend events...
            </div>
          ) : (
            <div className="space-y-3">
              {events.map((ev) => (
                <div key={`${ev.seq}-${ev.agent_name}`} className="panel-card p-5 border-l-4 border-l-[#3977D5]">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-[#EAF3FF] border border-[#CFE0FB] px-1.5 py-0.5 text-[10px] font-mono font-bold text-[#1F4F9E] tabular-nums">
                        #{ev.seq}
                      </span>
                      <span className="text-sm font-bold text-[#172B4D]">{ev.agent_name}</span>
                      <span className="text-[10.5px] font-mono font-medium text-[#4E3299] bg-[#F1ECFF] border border-[#DCD2F8] px-1.5 py-0.5 rounded-md">
                        {ev.phase}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono text-[#526579] tabular-nums">
                      {new Date(ev.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                  <div className="text-xs font-semibold text-[#172B4D] mb-1">{ev.action}</div>
                  <p className="text-xs text-[#526579] leading-relaxed">{ev.summary}</p>
                  {ev.evidence_ids.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-3">
                      {ev.evidence_ids.map((eid) => (
                        <span
                          key={eid}
                          className="rounded-md bg-[#F3FBF7] border border-[#D8EAE1] px-1.5 py-0.5 text-[10px] font-mono font-medium text-[#172B4D]"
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
        </section>

        {/* Right Column */}
        <aside className="space-y-4">
          {diagnosis?.security_summary && (
            <div className="panel-card p-5 border-l-4 border-l-[#2D9A72]">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#166047] mb-3">
                <ShieldAlert className="h-4 w-4 text-[#2D9A72]" />
                Prompt Injection & PII Shield
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="panel-soft p-3">
                  <div className="text-[#526579] text-[10.5px] font-medium">Redactions</div>
                  <div className="text-lg font-bold text-[#172B4D] tabular-nums mt-0.5">
                    {diagnosis.security_summary.total_redactions ?? 0}
                  </div>
                </div>
                <div className="panel-soft p-3">
                  <div className="text-[#526579] text-[10.5px] font-medium">Neutralized</div>
                  <div className="text-lg font-bold text-[#944A18] tabular-nums mt-0.5">
                    {diagnosis.security_summary.prompt_injections_neutralized ?? 0}
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="panel-card p-5">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#172B4D] mb-3">
              <Wrench className="h-4 w-4 text-[#3977D5]" />
              Read-Only Tool Calls ({allToolCalls.length})
            </div>
            <div className="space-y-2 max-h-[320px] overflow-y-auto pr-1">
              {allToolCalls.map((tc) => (
                <div key={tc.call_id} className="panel-soft p-3 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-[#172B4D] truncate">{tc.tool_name}</span>
                    <StatusBadge value={tc.status === 'success' ? 'diagnosed' : tc.status} />
                  </div>
                  <div className="text-[#526579] mt-1.5 flex items-center justify-between font-mono text-[10px] tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <Database className="h-3 w-3" />
                      {tc.records_returned} records
                    </span>
                    <span>{tc.duration_ms.toFixed(1)} ms</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {diagnosis && (
            <div className="panel-card p-5">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#172B4D] mb-2.5">
                <AlertTriangle className="h-4 w-4 text-[#B88B22]" />
                Missing Evidence ({diagnosis.missing_evidence.length})
              </div>
              {diagnosis.missing_evidence.length === 0 ? (
                <p className="text-xs text-[#166047] font-medium">All planned evidence sources responded.</p>
              ) : (
                <ul className="space-y-2 text-xs text-[#526579]">
                  {diagnosis.missing_evidence.map((m) => (
                    <li
                      key={m.source_type}
                      className="rounded-lg bg-[#FFF7DF] border border-[#EEDBA3] p-2.5 leading-relaxed"
                    >
                      <span className="font-mono font-bold text-[#7E5C10]">{m.source_type}:</span> {m.reason}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
