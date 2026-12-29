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
import { PageHeader } from '../components/PageHeader';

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
    api
      .listIncidents()
      .then((list) => {
        setIncidents(list);
        const qid = params.get('id');
        if (qid) setSelectedId(qid);
        else if (list.length > 0 && !selectedId) {
          const firstDone =
            list.find((i) => ['diagnosed', 'false_positive', 'inconclusive'].includes(i.status)) || list[0];
          setSelectedId(firstDone.incident_id);
          setParams({ id: firstDone.incident_id });
        }
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load incidents'));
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
    <div className="space-y-4">
      <PageHeader
        title="Incident Forensics Workspace"
        subtitle="Evidence-backed root-cause diagnosis, interactive causal & provenance graphs, timeline, and competing hypotheses."
        icon={<GitBranch className="h-5 w-5" />}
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
                  {i.incident_id} — {i.incident_type || i.status}
                </option>
              ))}
            </select>
            {diagnosis && (
              <button
                onClick={() => navigate(`/approvals?id=${encodeURIComponent(selectedId)}`)}
                className="h-9 inline-flex items-center gap-1.5 rounded-lg bg-[#3977D5] px-4 text-xs font-semibold text-white hover:bg-[#2F66BC] shadow-sm transition-colors cursor-pointer"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Remediation Approval
              </button>
            )}
          </>
        }
      />

      {error && (
        <div className="rounded-[10px] border border-[#EEDBA3] bg-[#FFF7DF] px-4 py-3 text-sm text-[#7E5C10]">
          {error}
        </div>
      )}

      {loading && (
        <div className="panel-card p-10 text-center text-sm text-[#526579]">
          Loading forensic workspace...
        </div>
      )}

      {diagnosis && !loading && (
        <>
          {/* Root Cause Summary Banner */}
          <section className="panel-card p-5 border-l-4 border-l-[#3977D5] space-y-3.5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-bold text-[#526579]">{diagnosis.incident_id}</span>
                <StatusBadge value={diagnosis.status} />
                <StatusBadge value={diagnosis.severity} />
                <span className="rounded-md bg-[#EAF3FF] border border-[#CFE0FB] px-2 py-0.5 text-[11px] font-mono font-semibold text-[#1F4F9E]">
                  {diagnosis.incident_type}
                </span>
              </div>
              <div className="sm:text-right shrink-0">
                <div className="text-[10.5px] uppercase tracking-wide font-semibold text-[#526579]">
                  Calibrated Confidence
                </div>
                <div className="text-xl font-bold text-[#172B4D] tabular-nums leading-tight">
                  {(diagnosis.confidence * 100).toFixed(1)}%
                  <span className="ml-1.5 text-[11px] font-medium text-[#526579]">
                    ({diagnosis.confidence_breakdown.uncertainty_level} uncertainty)
                  </span>
                </div>
              </div>
            </div>

            <p className="text-sm text-[#172B4D] leading-relaxed font-medium">{diagnosis.root_cause}</p>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-3 border-t border-[#D8EAE1] text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-[#526579]">Evidence IDs:</span>
                {diagnosis.evidence_ids.map((id) => (
                  <span
                    key={id}
                    className="rounded-md bg-[#F1ECFF] border border-[#DCD2F8] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#4E3299]"
                  >
                    {id}
                  </span>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-[#526579]">Affected:</span>
                {diagnosis.affected_components.length > 0 ? (
                  diagnosis.affected_components.map((c) => (
                    <span
                      key={c}
                      className="rounded-md bg-[#FFF2E6] border border-[#F4D5B8] px-1.5 py-0.5 font-mono text-[10px] text-[#944A18]"
                    >
                      {c}
                    </span>
                  ))
                ) : (
                  <span className="text-[#166047] font-medium">None (benign)</span>
                )}
              </div>
            </div>
          </section>

          {/* Interactive Graphs Tabs */}
          <section className="panel-card p-5 space-y-3.5">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => setActiveGraph('causal')}
                  className={`h-9 inline-flex items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold cursor-pointer transition-colors ${
                    activeGraph === 'causal'
                      ? 'bg-[#3977D5] text-white shadow-sm'
                      : 'bg-[#F3FBF7] border border-[#D8EAE1] text-[#526579] hover:bg-[#EAF3FF] hover:text-[#1F4F9E]'
                  }`}
                >
                  <Network className="h-3.5 w-3.5" />
                  Causal Dependency Graph
                </button>
                <button
                  onClick={() => setActiveGraph('provenance')}
                  className={`h-9 inline-flex items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold cursor-pointer transition-colors ${
                    activeGraph === 'provenance'
                      ? 'bg-[#3977D5] text-white shadow-sm'
                      : 'bg-[#F3FBF7] border border-[#D8EAE1] text-[#526579] hover:bg-[#EAF3FF] hover:text-[#1F4F9E]'
                  }`}
                >
                  <FileSearch className="h-3.5 w-3.5" />
                  Evidence Provenance Graph
                </button>
              </div>
              <span className="text-xs text-[#526579]">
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
          </section>

          {/* Plotly Analytical Row (balanced heights) */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
            <div className="panel-card p-5 flex flex-col h-full">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#172B4D] mb-2">
                Confidence & Uncertainty Engine Breakdown
              </h3>
              <ConfidenceBreakdownChart breakdown={diagnosis.confidence_breakdown} />
              {diagnosis.confidence_breakdown.score_vs_confidence_note && (
                <p className="mt-3 rounded-lg bg-[#F1ECFF]/70 border border-[#DCD2F8] px-3 py-2 text-[11px] text-[#4E3299] leading-relaxed">
                  <span className="font-semibold text-[#172B4D]">Hypothesis Score vs Calibrated Confidence: </span>
                  {diagnosis.confidence_breakdown.score_vs_confidence_note}
                </p>
              )}
              <ul className="mt-2.5 space-y-1 text-[11.5px] text-[#526579]">
                {diagnosis.confidence_breakdown.calibration_notes.map((n, idx) => (
                  <li key={idx}>• {n}</li>
                ))}
              </ul>
            </div>

            <div className="panel-card p-5 flex flex-col h-full">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#172B4D] mb-2">
                Statistical Anomaly Detection (Baseline vs Incident)
              </h3>
              <SignalMetricsChart metrics={diagnosis.signal_analysis.metric_summaries} />
              <div className="mt-3 panel-soft px-3 py-2 text-[11.5px] text-[#526579] leading-relaxed">
                {diagnosis.signal_analysis.rationale}
              </div>
            </div>
          </section>

          {/* Hypothesis Comparison Matrix */}
          <section className="panel-card overflow-hidden">
            <div className="px-4 py-3.5 border-b border-[#D8EAE1] bg-[#F3FBF7]">
              <h3 className="text-[13px] font-bold uppercase tracking-wider text-[#172B4D]">
                Competing Hypotheses Evaluated ({diagnosis.hypotheses.length})
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#F3FBF7]/70 text-[10.5px] uppercase tracking-wider text-[#526579] border-b border-[#D8EAE1]">
                  <tr>
                    <th className="px-4 py-3 text-left font-semibold whitespace-nowrap">Rank</th>
                    <th className="px-4 py-3 text-left font-semibold min-w-[180px]">Hypothesis</th>
                    <th className="px-4 py-3 text-left font-semibold whitespace-nowrap">Verdict</th>
                    <th className="px-4 py-3 text-right font-semibold whitespace-nowrap">Hyp. Score</th>
                    <th className="px-4 py-3 text-left font-semibold whitespace-nowrap">Supporting</th>
                    <th className="px-4 py-3 text-left font-semibold whitespace-nowrap">Contradicting</th>
                    <th className="px-4 py-3 text-left font-semibold whitespace-nowrap">Missing / Unavail.</th>
                    <th className="px-4 py-3 text-left font-semibold min-w-[240px]">Reasoning / Status Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D8EAE1]/80">
                  {diagnosis.hypotheses.map((h) => {
                    const missingSources = h.unavailable_evidence_sources?.length
                      ? h.unavailable_evidence_sources
                      : h.missing_evidence_needed;
                    return (
                      <tr
                        key={h.hypothesis_id}
                        className={`align-top transition-colors ${
                          h.status === 'supported' ? 'bg-[#EAF3FF]/55' : 'hover:bg-[#F3FBF7]/60'
                        }`}
                      >
                        <td className="px-4 py-3 font-mono font-bold text-[#526579] tabular-nums">
                          #{h.priority_rank}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-[#172B4D]">{h.title}</div>
                          <div className="text-[10px] font-mono text-[#526579] mt-0.5">{h.category}</div>
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge value={h.status} />
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-[#172B4D] tabular-nums">
                          {h.score.toFixed(2)}
                        </td>
                        <td className="px-4 py-3 font-mono text-[10.5px] text-[#4E3299]">
                          {h.direct_supporting_evidence_ids?.length || h.indirect_evidence_ids?.length ? (
                            <div className="space-y-0.5">
                              {h.direct_supporting_evidence_ids?.length ? (
                                <div>
                                  <span className="font-semibold text-[#166047]">D:</span>{' '}
                                  {h.direct_supporting_evidence_ids.join(', ')}
                                </div>
                              ) : null}
                              {h.indirect_evidence_ids?.length ? (
                                <div>
                                  <span className="font-semibold text-[#526579]">I:</span>{' '}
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
                        <td className="px-4 py-3 font-mono text-[10.5px] text-[#912C4E]">
                          {h.contradicting_evidence_ids.length > 0 ? h.contradicting_evidence_ids.join(', ') : '—'}
                        </td>
                        <td className="px-4 py-3 font-mono text-[10.5px] text-[#7E5C10]">
                          {missingSources.length > 0 ? missingSources.join(', ') : '—'}
                        </td>
                        <td className="px-4 py-3 text-[#526579] space-y-1 leading-relaxed">
                          <div>{h.verdict_rationale || h.elimination_reason || h.plausibility_rationale}</div>
                          {h.strength_vs_winner && h.priority_rank > 1 && (
                            <div className="text-[10.5px] text-[#526579] italic">{h.strength_vs_winner}</div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Temporal Timeline + Contradictory Evidence */}
          <section className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
            <div className="lg:col-span-2 panel-card p-5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#172B4D] flex items-center gap-2 mb-4">
                <Clock className="h-4 w-4 text-[#3977D5]" />
                Temporal Incident Reconstruction ({diagnosis.timeline.length} events)
              </h3>
              <div className="space-y-3.5 border-l-2 border-[#D8EAE1] pl-5 ml-2">
                {diagnosis.timeline.map((t) => (
                  <div key={t.event_id} className="relative">
                    <span
                      className={`absolute -left-[27px] top-1.5 h-3 w-3 rounded-full border-2 border-white shadow-xs ${
                        t.is_origin_candidate
                          ? 'bg-[#C85078]'
                          : t.event_type === 'no_op'
                          ? 'bg-[#CBD5E1]'
                          : t.event_type === 'error'
                          ? 'bg-[#CC7636]'
                          : t.event_type === 'change'
                          ? 'bg-[#3977D5]'
                          : 'bg-[#7254C7]'
                      }`}
                    />
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="font-mono font-semibold text-[#526579] tabular-nums">
                        {t.timestamp.replace('T', ' ').slice(0, 19)}
                      </span>
                      <span className="font-mono font-semibold text-[#172B4D]">{t.component}</span>
                      <span className="rounded-md bg-[#F3FBF7] border border-[#D8EAE1] px-1.5 py-0.5 text-[10px] font-mono text-[#526579]">
                        {t.causal_role}
                      </span>
                      {t.is_origin_candidate && (
                        <span className="rounded-md bg-[#FCECF1] border border-[#F0C6D4] px-1.5 py-0.5 text-[10px] font-bold text-[#912C4E]">
                          ORIGIN
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-semibold text-[#172B4D] mt-1">{t.title}</div>
                    <div className="text-xs text-[#526579] leading-relaxed mt-0.5">
                      {t.description}{' '}
                      <span className="font-mono text-[10.5px] font-medium text-[#4E3299]">
                        [{t.evidence_ids.join(', ')}]
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-4">
              <div className="panel-card p-5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#172B4D] flex items-center gap-1.5 mb-3">
                  <AlertCircle className="h-4 w-4 text-[#CC7636]" />
                  Contradictory / Competing Evidence
                </h3>
                {diagnosis.contradictory_evidence.length === 0 ? (
                  <p className="text-xs text-[#526579]">No major contradictory evidence flagged.</p>
                ) : (
                  <div className="space-y-2">
                    {diagnosis.contradictory_evidence.map((c, idx) => (
                      <div key={idx} className="rounded-lg bg-[#FFF2E6] border border-[#F4D5B8] p-3 text-xs">
                        <div className="font-mono font-bold text-[#944A18]">{c.evidence_id}</div>
                        <div className="text-[#172B4D] mt-0.5 leading-relaxed">{c.explanation}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="panel-card p-5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#172B4D] mb-3">
                  Retrieved Evidence Ledger ({evidence.length})
                </h3>
                <div className="space-y-2 max-h-[320px] overflow-y-auto pr-1">
                  {evidence.map((ev) => (
                    <div key={ev.evidence_id} className="panel-soft p-2.5 text-[11px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-[#4E3299]">{ev.evidence_id}</span>
                        <span className="text-[10px] text-[#526579] font-mono">{ev.source_type}</span>
                      </div>
                      <div className="text-[#172B4D] font-medium mt-0.5 leading-snug">{ev.title}</div>
                      {(ev.redactions_applied.length > 0 || ev.security_flags.length > 0) && (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {ev.redactions_applied.length > 0 && (
                            <span className="rounded bg-[#E8F7F1] border border-[#BFE4D4] px-1.5 py-0.5 text-[9.5px] font-mono text-[#166047]">
                              redacted: {ev.redactions_applied.join(', ')}
                            </span>
                          )}
                          {ev.security_flags.length > 0 && (
                            <span className="rounded bg-[#FCECF1] border border-[#F0C6D4] px-1.5 py-0.5 text-[9.5px] font-mono text-[#912C4E]">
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
          </section>
        </>
      )}
    </div>
  );
};
