import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle2, RotateCcw, Search, ShieldAlert, ShieldCheck, XCircle } from 'lucide-react';
import { api } from '../api/client';
import type { ApprovalDecision, ApprovalRecord, DiagnosisResponse, IncidentSummary } from '../types';
import { StatusBadge } from '../components/StatusBadge';

export const RemediationApprovalPage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const [incidents, setIncidents] = useState<IncidentSummary[]>([]);
  const [selectedId, setSelectedId] = useState(params.get('id') || '');
  const [diagnosis, setDiagnosis] = useState<DiagnosisResponse | null>(null);
  const [approvals, setApprovals] = useState<ApprovalRecord[]>([]);
  const [reviewer, setReviewer] = useState('On-Call Lead Engineer');
  const [comments, setComments] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.listIncidents().then((list) => {
      setIncidents(list);
      const qid = params.get('id');
      if (qid) setSelectedId(qid);
      else if (list.length > 0 && !selectedId) {
        const firstDone = list.find((i) => ['diagnosed', 'false_positive', 'inconclusive'].includes(i.status)) || list[0];
        setSelectedId(firstDone.incident_id);
        setParams({ id: firstDone.incident_id });
      }
    }).catch((e) => setError(e instanceof Error ? e.message : 'Unable to load incidents'));
  }, []);

  const refresh = async (id: string) => {
    try {
      const [d, hist] = await Promise.all([api.getDiagnosis(id), api.getApprovals(id)]);
      setDiagnosis(d);
      setApprovals(hist);
      setError(null);
    } catch (e) {
      setDiagnosis(null);
      setError(e instanceof Error ? e.message : 'Remediation proposal not ready yet.');
    }
  };

  useEffect(() => {
    if (selectedId) refresh(selectedId);
  }, [selectedId]);

  const handleDecision = async (decision: ApprovalDecision) => {
    if (!selectedId || !reviewer.trim()) {
      setError('Reviewer name is required.');
      return;
    }
    setSubmitting(true);
    setNotice(null);
    setError(null);
    try {
      const rec = await api.submitApproval(selectedId, {
        decision,
        reviewer: reviewer.trim(),
        comments: comments.trim(),
      });
      setNotice(
        `Decision '${rec.decision}' recorded for audit by ${rec.reviewer}. No external system changes were executed.`,
      );
      setComments('');
      await refresh(selectedId);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to record decision');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0b1f3a] flex items-center gap-2">
            <ShieldCheck className="h-6 w-6 text-blue-700" />
            Remediation Approval Center
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Human-in-the-loop approval gate. Decisions are audit-logged ONLY and never auto-execute changes.
          </p>
        </div>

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
              {i.incident_id} — {i.approval_status}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}
      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>
      )}

      {diagnosis && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 space-y-5">
            <div className="panel-card p-5 border-l-4 border-l-emerald-600 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold text-slate-600">
                    {diagnosis.remediation.approval_package_id}
                  </span>
                  <StatusBadge value={diagnosis.approval_status} />
                </div>
                <span className="rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                  AUTO-EXECUTION DISABLED
                </span>
              </div>
              <h2 className="text-base font-bold text-[#0b1f3a]">Recommended Remediation Strategy</h2>
              <p className="text-sm text-slate-700 leading-relaxed">{diagnosis.remediation.recommendation}</p>
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700">
                <span className="font-semibold text-[#0b1f3a]">Expected Impact: </span>
                {diagnosis.remediation.expected_impact}
              </div>
            </div>

            <div className="panel-card p-5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#0b1f3a] mb-3">
                Proposed Manual Execution Steps
              </h3>
              <div className="space-y-2.5">
                {diagnosis.remediation.proposed_steps.map((s) => (
                  <div key={s.step} className="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                    <span className="h-6 w-6 shrink-0 rounded-full bg-[#0b1f3a] text-white text-xs font-bold flex items-center justify-center">
                      {s.step}
                    </span>
                    <div className="flex-1 text-xs">
                      <div className="font-semibold text-slate-900">{s.action}</div>
                      <div className="text-slate-500 mt-0.5">Owner: {s.owner} • Human execution required</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="panel-card p-4">
                <h4 className="text-xs font-bold uppercase text-rose-700 flex items-center gap-1.5 mb-2">
                  <ShieldAlert className="h-4 w-4" /> Risk Analysis
                </h4>
                <ul className="space-y-1.5 text-xs text-slate-600">
                  {diagnosis.remediation.risks.map((r, i) => (
                    <li key={i}>• {r}</li>
                  ))}
                </ul>
              </div>
              <div className="panel-card p-4">
                <h4 className="text-xs font-bold uppercase text-blue-700 flex items-center gap-1.5 mb-2">
                  <CheckCircle2 className="h-4 w-4" /> Validation Steps
                </h4>
                <ul className="space-y-1.5 text-xs text-slate-600">
                  {diagnosis.remediation.validation_steps.map((v, i) => (
                    <li key={i}>• {v}</li>
                  ))}
                </ul>
              </div>
              <div className="panel-card p-4">
                <h4 className="text-xs font-bold uppercase text-amber-700 flex items-center gap-1.5 mb-2">
                  <RotateCcw className="h-4 w-4" /> Rollback Plan
                </h4>
                <ul className="space-y-1.5 text-xs text-slate-600">
                  {diagnosis.remediation.rollback_plan.map((rb, i) => (
                    <li key={i}>• {rb}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          {/* Decision Panel */}
          <div className="space-y-4">
            <div className="panel-card p-5 space-y-4">
              <h3 className="text-sm font-bold text-[#0b1f3a]">Record Human Decision</h3>
              <div>
                <label className="block text-[11px] font-semibold uppercase text-slate-600 mb-1">Reviewer Name</label>
                <input
                  type="text"
                  value={reviewer}
                  onChange={(e) => setReviewer(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase text-slate-600 mb-1">Review Notes</label>
                <textarea
                  rows={3}
                  value={comments}
                  onChange={(e) => setComments(e.target.value)}
                  placeholder="Document rationale, ticket reference, or requested follow-up..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div className="space-y-2">
                <button
                  disabled={submitting}
                  onClick={() => handleDecision('approved')}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                >
                  <CheckCircle2 className="h-4 w-4" /> Approve Plan (Record Only)
                </button>
                <button
                  disabled={submitting}
                  onClick={() => handleDecision('more_investigation')}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                >
                  <Search className="h-4 w-4" /> Request Further Investigation
                </button>
                <button
                  disabled={submitting}
                  onClick={() => handleDecision('rejected')}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
                >
                  <XCircle className="h-4 w-4" /> Reject Recommendation
                </button>
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Recording approval updates CausalX AI&apos;s internal audit log only. Engineers execute verified changes via their standard change-management workflow.
              </p>
            </div>

            <div className="panel-card p-4">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#0b1f3a] mb-2">
                Approval Audit History ({approvals.length})
              </h4>
              {approvals.length === 0 ? (
                <p className="text-xs text-slate-500">No decisions recorded yet.</p>
              ) : (
                <div className="space-y-2">
                  {approvals.map((a) => (
                    <div key={a.id} className="rounded border border-slate-200 bg-slate-50 p-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <StatusBadge value={a.decision} />
                        <span className="text-[10px] font-mono text-slate-400">
                          {new Date(a.created_at).toLocaleString()}
                        </span>
                      </div>
                      <div className="font-semibold text-slate-800 mt-1">{a.reviewer}</div>
                      {a.comments && <div className="text-slate-600 mt-0.5">{a.comments}</div>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
