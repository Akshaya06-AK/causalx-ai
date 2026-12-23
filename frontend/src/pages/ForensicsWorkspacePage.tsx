import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  Clock,
  FileSearch,
  GitBranch,
  Network,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../api/client';
import type { DiagnosisResponse, EvidenceItem, IncidentSummary } from '../types';
import { StatusBadge } from '../components/StatusBadge';
import { CausalGraphView } from '../components/CausalGraphView';
import { ProvenanceGraphView } from '../components/ProvenanceGraphView';
import { ConfidenceBreakdownChart } from '../components/ConfidenceBreakdownChart';
import { SignalMetricsChart } from '../components/SignalMetricsChart';

export const ForensicsWorkspacePage: React.FC = () => {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [incidents, setIncidents] = useState<IncidentSummary[]>([]);
  const [selectedId, setSelectedId] = useState(params.get('id') || '');
  const [diagnosis, setDiagnosis] = useState<DiagnosisResponse | null>(null);
  const [evidence, setEvidence] = useState<EvidenceItem[]>([]);
  const [activeGraph, setActiveGraph] = useState<'causal' | 'provenance'>('causal');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.listIncidents().then((list) => {
      setIncidents(list);
      const qid = params.get('id');
      if (qid) setSelectedId(qid);
      else if (list.length > 0 && !selectedId) {
        const firstDone =
          list.find((i) => ['diagnosed', 'false_positive', 'inconclusive'].includes(i.status)) || list[0];
        setSelectedId(firstDone.incident_id);
        setParams({ id: firstDone.incident_id });
      }
    }).catch((e) => setError(e instanceof Error ? e.message : 'Failed to load incidents'));
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    setLoading(true);
    setError(null);
    Promise.all([api.getDiagnosis(selectedId), api.getEvidence(selectedId)])
      .then(([d, ev]) => {
        setDiagnosis(d);
        setEvidence(ev);
      })
      .catch((e) => {
        setDiagnosis(null);
        setEvidence([]);
        setError(e instanceof Error ? e.message : 'Diagnosis not ready yet.');
      })
      .finally(() => setLoading(false));
  }, [selectedId]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0b1f3a] flex items-center gap-2">
            <GitBranch className="h-6 w-6 text-blue-700" />
            Incident Forensics Workspace
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Evidence-backed root-cause diagnosis, interactive causal & provenance graphs, timeline, and competing hypotheses.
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
                {i.incident_id} — {i.incident_type || i.status}
              </option>
            ))}
          </select>
          {diagnosis && (
            <button
              onClick={() => navigate(`/approvals?id=${encodeURIComponent(selectedId)}`)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0b1f3a] px-4 py-2 text-xs font-semibold text-white hover:bg-[#112d52] cursor-pointer"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-cyan-300" />
              Remediation Approval
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          {error}
        </div>
      )}

      {loading && <div className="panel-card p-10 text-center text-sm text-slate-500">Loading forensic workspace...</div>}

      {diagnosis && !loading && (
        <>
          {/* Root Cause Summary Banner */}
          <div className="panel-card p-5 border-l-4 border-l-[#0b1f3a] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-bold text-slate-600">{diagnosis.incident_id}</span>
                <StatusBadge value={diagnosis.status} />
                <StatusBadge value={diagnosis.severity} />
                <span className="rounded-md bg-blue-50 border border-blue-200 px-2 py-0.5 text-[11px] font-mono font-semibold text-blue-800">
                  {diagnosis.incident_type}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <div className="text-right">
                  <div className="text-[10px] uppercase font-semibold text-slate-500">Calibrated Confidence</div>
                  <div className="text-xl font-bold text-[#0b1f3a]">
                    {(diagnosis.confidence * 100).toFixed(1)}%
                    <span className="ml-1.5 text-[11px] font-medium text-slate-500">
                      ({diagnosis.confidence_breakdown.uncertainty_level} uncertainty)
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <p className="text-sm text-slate-800 leading-relaxed font-medium">{diagnosis.root_cause}</p>

            <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-slate-100 text-xs">
              <div>
                <span className="font-semibold text-slate-500 mr-1.5">Evidence IDs:</span>
                {diagnosis.evidence_ids.map((id) => (
                  <span
                    key={id}
                    className="inline-block mr-1 rounded bg-cyan-50 border border-cyan-200 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-cyan-800"
                  >
                    {id}
                  </span>
                ))}
              </div>
              <div>
                <span className="font-semibold text-slate-500 mr-1.5">Affected:</span>
                {diagnosis.affected_components.length > 0 ? (
                  diagnosis.affected_components.map((c) => (
                    <span
                      key={c}
                      className="inline-block mr-1 rounded bg-slate-100 border border-slate-200 px-1.5 py-0.5 font-mono text-[10px] text-slate-700"
                    >
                      {c}
                    </span>
                  ))
                ) : (
                  <span className="text-emerald-700 font-medium">None (benign)</span>
                )}
              </div>
            </div>
          </div>

          {/* Interactive Graphs Tabs */}
          <div className="panel-card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setActiveGraph('causal')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
                    activeGraph === 'causal'
                      ? 'bg-[#0b1f3a] text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <Network className="h-3.5 w-3.5" />
                  Causal Dependency Graph
                </button>
                <button
                  onClick={() => setActiveGraph('provenance')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
                    activeGraph === 'provenance'
                      ? 'bg-[#0b1f3a] text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <FileSearch className="h-3.5 w-3.5" />
                  Evidence Provenance Graph
                </button>
              </div>
              <span className="text-xs text-slate-500">
                {activeGraph === 'causal'
                  ? String(diagnosis.causal_graph.summary?.causation_vs_correlation || '')
                  : `${diagnosis.provenance_graph.summary?.evidence_nodes || 0} evidence nodes linked to ${diagnosis.provenance_graph.summary?.hypothesis_nodes || 0} hypotheses`}
              </span>
            </div>

            {activeGraph === 'causal' ? (
              <CausalGraphView graph={diagnosis.causal_graph} />
            ) : (
              <ProvenanceGraphView graph={diagnosis.provenance_graph} />
            )}
          </div>

          {/* Plotly Analytical Row */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="panel-card p-5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#0b1f3a] mb-2">
                Confidence & Uncertainty Engine Breakdown
              </h3>
              <ConfidenceBreakdownChart breakdown={diagnosis.confidence_breakdown} />
              {diagnosis.confidence_breakdown.score_vs_confidence_note && (
                <p className="mt-2 rounded bg-slate-50 border border-slate-200 px-2.5 py-2 text-[11px] text-slate-600 leading-relaxed">
                  <span className="font-semibold text-[#0b1f3a]">Hypothesis Score vs Calibrated Confidence: </span>
                  {diagnosis.confidence_breakdown.score_vs_confidence_note}
                </p>
              )}
              <ul className="mt-2 space-y-1 text-[11px] text-slate-600">
                {diagnosis.confidence_breakdown.calibration_notes.map((n, idx) => (
                  <li key={idx}>• {n}</li>
                ))}
              </ul>
            </div>
            <div className="panel-card p-5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#0b1f3a] mb-2">
                Statistical Anomaly Detection (Baseline vs Incident)
              </h3>
              <SignalMetricsChart metrics={diagnosis.signal_analysis.metric_summaries} />
              <p className="mt-2 text-[11px] text-slate-600">{diagnosis.signal_analysis.rationale}</p>
            </div>
          </div>

          {/* Hypothesis Comparison Matrix */}
          <div className="panel-card overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#0b1f3a]">
                Competing Hypotheses Evaluated ({diagnosis.hypotheses.length})
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5 text-left">Rank</th>
                    <th className="px-4 py-2.5 text-left">Hypothesis</th>
                    <th className="px-4 py-2.5 text-left">Verdict</th>
                    <th className="px-4 py-2.5 text-left">Hyp. Score</th>
                    <th className="px-4 py-2.5 text-left">Supporting</th>
                    <th className="px-4 py-2.5 text-left">Contradicting</th>
                    <th className="px-4 py-2.5 text-left">Missing / Unavail.</th>
                    <th className="px-4 py-2.5 text-left">Reasoning / Status Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {diagnosis.hypotheses.map((h) => {
                    const missingSources = h.unavailable_evidence_sources?.length
                      ? h.unavailable_evidence_sources
                      : h.missing_evidence_needed;
                    return (
                      <tr key={h.hypothesis_id} className={h.status === 'supported' ? 'bg-blue-50/40' : ''}>
                        <td className="px-4 py-3 font-mono font-bold text-slate-700">#{h.priority_rank}</td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-[#0b1f3a]">{h.title}</div>
                          <div className="text-[10px] font-mono text-slate-500">{h.category}</div>
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge value={h.status} />
                        </td>
                        <td className="px-4 py-3 font-mono font-bold text-slate-900">{h.score.toFixed(2)}</td>
                        <td className="px-4 py-3 font-mono text-[10px] text-cyan-800">
                          {h.direct_supporting_evidence_ids?.length || h.indirect_evidence_ids?.length ? (
                            <div className="space-y-0.5">
                              {h.direct_supporting_evidence_ids?.length ? (
                                <div>
                                  <span className="font-semibold text-emerald-700">D:</span>{' '}
                                  {h.direct_supporting_evidence_ids.join(', ')}
                                </div>
                              ) : null}
                              {h.indirect_evidence_ids?.length ? (
                                <div>
                                  <span className="font-semibold text-slate-500">I:</span>{' '}
                                  {h.indirect_evidence_ids.join(', ')}
                                </div>
                              ) : null}
                            </div>
                          ) : h.supporting_evidence_ids.length > 0 ? (
                            h.supporting_evidence_ids.join(', ')
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono text-[10px] text-rose-700">
                          {h.contradicting_evidence_ids.length > 0 ? h.contradicting_evidence_ids.join(', ') : '—'}
                        </td>
                        <td className="px-4 py-3 font-mono text-[10px] text-amber-700">
                          {missingSources.length > 0 ? missingSources.join(', ') : '—'}
                        </td>
                        <td className="px-4 py-3 text-slate-600 max-w-sm space-y-1">
                          <div>{h.verdict_rationale || h.elimination_reason || h.plausibility_rationale}</div>
                          {h.strength_vs_winner && h.priority_rank > 1 && (
                            <div className="text-[10px] text-slate-500 italic">{h.strength_vs_winner}</div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Temporal Timeline + Contradictory Evidence */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 panel-card p-5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#0b1f3a] flex items-center gap-2 mb-4">
                <Clock className="h-4 w-4 text-blue-700" />
                Temporal Incident Reconstruction ({diagnosis.timeline.length} events)
              </h3>
              <div className="space-y-3 border-l-2 border-slate-200 pl-4 ml-2">
                {diagnosis.timeline.map((t) => (
                  <div key={t.event_id} className="relative">
                    <span
                      className={`absolute -left-[22px] top-1.5 h-3 w-3 rounded-full border-2 border-white ${
                        t.is_origin_candidate
                          ? 'bg-rose-600'
                          : t.event_type === 'no_op'
                          ? 'bg-slate-400'
                          : t.event_type === 'error'
                          ? 'bg-amber-500'
                          : t.event_type === 'change'
                          ? 'bg-blue-600'
                          : 'bg-cyan-600'
                      }`}
                    />
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="font-mono font-semibold text-slate-500">
                        {t.timestamp.replace('T', ' ').slice(0, 19)}
                      </span>
                      <span className="font-mono font-semibold text-[#0b1f3a]">{t.component}</span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-mono text-slate-600">
                        {t.causal_role}
                      </span>
                      {t.is_origin_candidate && (
                        <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                          ORIGIN
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-semibold text-slate-900 mt-0.5">{t.title}</div>
                    <div className="text-xs text-slate-600">
                      {t.description}{' '}
                      <span className="font-mono text-[10px] text-cyan-700">[{t.evidence_ids.join(', ')}]</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-4">
              <div className="panel-card p-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#0b1f3a] flex items-center gap-1.5 mb-2">
                  <AlertCircle className="h-4 w-4 text-amber-600" />
                  Contradictory / Competing Evidence
                </h3>
                {diagnosis.contradictory_evidence.length === 0 ? (
                  <p className="text-xs text-slate-500">No major contradictory evidence flagged.</p>
                ) : (
                  <div className="space-y-2">
                    {diagnosis.contradictory_evidence.map((c, idx) => (
                      <div key={idx} className="rounded bg-amber-50 border border-amber-200 p-2.5 text-xs">
                        <div className="font-mono font-bold text-amber-800">{c.evidence_id}</div>
                        <div className="text-slate-700 mt-0.5">{c.explanation}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="panel-card p-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#0b1f3a] mb-2">
                  Retrieved Evidence Ledger ({evidence.length})
                </h3>
                <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                  {evidence.map((ev) => (
                    <div key={ev.evidence_id} className="rounded border border-slate-200 bg-slate-50 p-2 text-[11px]">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-mono font-bold text-cyan-800">{ev.evidence_id}</span>
                        <span className="text-[10px] text-slate-500 font-mono">{ev.source_type}</span>
                      </div>
                      <div className="text-slate-800 font-medium mt-0.5">{ev.title}</div>
                      {(ev.redactions_applied.length > 0 || ev.security_flags.length > 0) && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {ev.redactions_applied.length > 0 && (
                            <span className="rounded bg-emerald-100 px-1 py-0.5 text-[9px] font-mono text-emerald-800">
                              redacted: {ev.redactions_applied.join(', ')}
                            </span>
                          )}
                          {ev.security_flags.length > 0 && (
                            <span className="rounded bg-rose-100 px-1 py-0.5 text-[9px] font-mono text-rose-800">
                              injection neutralized
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
