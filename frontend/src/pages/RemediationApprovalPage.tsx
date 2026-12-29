import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle2, RotateCcw, Search, ShieldAlert, ShieldCheck, XCircle } from 'lucide-react';
import { api } from '../api/client';
import type { ApprovalDecision, ApprovalRecord, DiagnosisResponse, IncidentSummary } from '../types';
import { StatusBadge } from '../components/StatusBadge';
import { PageHeader } from '../components/PageHeader';
import { useAuth } from '../contexts/AuthContext';

export const RemediationApprovalPage: React.FC = () => {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const [incidents, setIncidents] = useState<IncidentSummary[]>([]);
  const [selectedId, setSelectedId] = useState(params.get('id') || '');
  const [diagnosis, setDiagnosis] = useState<DiagnosisResponse | null>(null);
  const [approvals, setApprovals] = useState<ApprovalRecord[]>([]);
  const [reviewer, setReviewer] = useState(user?.name || 'Incident Reviewer');
  const [comments, setComments] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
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
      .catch((e) => setError(e instanceof Error ? e.message : 'Unable to load incidents'));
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
    <div className="space-y-4">
      <PageHeader
        title="Remediation Approval Center"
        subtitle="Human-in-the-loop approval gate. Decisions are audit-logged ONLY and never auto-execute changes."
        icon={<ShieldCheck className="h-5 w-5" />}
        actions={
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
                {i.incident_id} — {i.approval_status}
              </option>
            ))}
          </select>
        }
      />

      {error && (
        <div className="rounded-[10px] border border-[#F0C6D4] bg-[#FCECF1] px-4 py-3 text-sm text-[#912C4E]">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-[10px] border border-[#BFE4D4] bg-[#FFFFFF] px-4 py-3 text-sm text-[#166047] shadow-sm">
          {notice}
        </div>
      )}

      {diagnosis && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
          <div className="lg:col-span-2 space-y-4">
            <section className="panel-card p-5 border-l-4 border-l-[#2D9A72] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold text-[#526579]">
                    {diagnosis.remediation.approval_package_id}
                  </span>
                  <StatusBadge value={diagnosis.approval_status} />
                </div>
                <span className="rounded-md bg-[#E8F7F1] border border-[#BFE4D4] px-2 py-0.5 text-[10.5px] font-bold text-[#166047]">
                  AUTO-EXECUTION DISABLED
                </span>
              </div>
              <h2 className="text-base font-bold text-[#172B4D]">Recommended Remediation Strategy</h2>
              <p className="text-sm text-[#172B4D] leading-relaxed">{diagnosis.remediation.recommendation}</p>
              <div className="panel-soft p-3 text-xs text-[#526579] leading-relaxed">
                <span className="font-semibold text-[#166047]">Expected Impact: </span>
                {diagnosis.remediation.expected_impact}
              </div>
            </section>

            <section className="panel-card p-5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#172B4D] mb-3.5">
                Proposed Manual Execution Steps
              </h3>
              <div className="space-y-2.5">
                {diagnosis.remediation.proposed_steps.map((s) => (
                  <div key={s.step} className="panel-soft flex items-start gap-3 p-3.5">
                    <span className="h-6 w-6 shrink-0 rounded-full bg-[#EAF3FF] border border-[#CFE0FB] text-[#1F4F9E] text-xs font-bold tabular-nums flex items-center justify-center">
                      {s.step}
                    </span>
                    <div className="flex-1 text-xs min-w-0">
                      <div className="font-semibold text-[#172B4D] leading-snug">{s.action}</div>
                      <div className="text-[#526579] mt-0.5">Owner: {s.owner} • Human execution required</div>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
              <div className="panel-card p-5 bg-[#FCECF1]/45 border-[#F0C6D4] flex flex-col h-full">
                <h4 className="text-xs font-bold uppercase tracking-wide text-[#912C4E] flex items-center gap-1.5 mb-2.5">
                  <ShieldAlert className="h-4 w-4 text-[#C85078] shrink-0" /> Risk Analysis
                </h4>
                <ul className="space-y-1.5 text-xs text-[#172B4D]/85 leading-relaxed">
                  {diagnosis.remediation.risks.map((r, i) => (
                    <li key={i}>• {r}</li>
                  ))}
                </ul>
              </div>
              <div className="panel-card p-5 bg-[#EAF3FF]/50 border-[#CFE0FB] flex flex-col h-full">
                <h4 className="text-xs font-bold uppercase tracking-wide text-[#1F4F9E] flex items-center gap-1.5 mb-2.5">
                  <CheckCircle2 className="h-4 w-4 text-[#3977D5] shrink-0" /> Validation Steps
                </h4>
                <ul className="space-y-1.5 text-xs text-[#172B4D]/85 leading-relaxed">
                  {diagnosis.remediation.validation_steps.map((v, i) => (
                    <li key={i}>• {v}</li>
                  ))}
                </ul>
              </div>
              <div className="panel-card p-5 bg-[#FFF2E6]/55 border-[#F4D5B8] flex flex-col h-full">
                <h4 className="text-xs font-bold uppercase tracking-wide text-[#944A18] flex items-center gap-1.5 mb-2.5">
                  <RotateCcw className="h-4 w-4 text-[#CC7636] shrink-0" /> Rollback Plan
                </h4>
                <ul className="space-y-1.5 text-xs text-[#172B4D]/85 leading-relaxed">
                  {diagnosis.remediation.rollback_plan.map((rb, i) => (
                    <li key={i}>• {rb}</li>
                  ))}
                </ul>
              </div>
            </section>
          </div>

          {/* Decision Panel */}
          <aside className="space-y-4">
            <div className="panel-card p-5 space-y-4">
              <h3 className="text-sm font-bold text-[#172B4D]">Record Human Decision</h3>
              {user?.role === 'demo' && (
                <div className="rounded-lg border border-[#EEDBA3] bg-[#FFF7DF] px-3 py-2 text-[11.5px] text-[#7E5C10]">
                  Shared demo account is strictly read-only. Remediation approvals require a personal reviewer or admin account.
                </div>
              )}
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wide text-[#526579] mb-1.5">
                  Reviewer Name
                </label>
                <input
                  type="text"
                  disabled={user?.role === 'demo'}
                  value={reviewer}
                  onChange={(e) => setReviewer(e.target.value)}
                  className="control-input h-9 w-full px-3 text-xs disabled:opacity-55"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wide text-[#526579] mb-1.5">
                  Review Notes
                </label>
                <textarea
                  rows={3}
                  disabled={user?.role === 'demo'}
                  value={comments}
                  onChange={(e) => setComments(e.target.value)}
                  placeholder="Document rationale, ticket reference, or requested follow-up..."
                  className="control-input w-full px-3 py-2 text-xs placeholder:text-[#94A3B8] resize-y disabled:opacity-55"
                />
              </div>
              <div className="space-y-2">
                <button
                  disabled={submitting || user?.role === 'demo'}
                  onClick={() => handleDecision('approved')}
                  className="h-9 w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#2D9A72] px-3 text-xs font-semibold text-white hover:bg-[#24825F] transition-colors disabled:opacity-45 cursor-pointer"
                >
                  <CheckCircle2 className="h-4 w-4" /> Approve Plan (Record Only)
                </button>
                <button
                  disabled={submitting || user?.role === 'demo'}
                  onClick={() => handleDecision('more_investigation')}
                  className="h-9 w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#3977D5] px-3 text-xs font-semibold text-white hover:bg-[#2F66BC] transition-colors disabled:opacity-45 cursor-pointer"
                >
                  <Search className="h-4 w-4" /> Request Further Investigation
                </button>
                <button
                  disabled={submitting || user?.role === 'demo'}
                  onClick={() => handleDecision('rejected')}
                  className="h-9 w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#C85078] px-3 text-xs font-semibold text-white hover:bg-[#B24268] transition-colors disabled:opacity-45 cursor-pointer"
                >
                  <XCircle className="h-4 w-4" /> Reject Recommendation
                </button>
              </div>
              <p className="text-[11px] text-[#526579] leading-relaxed">
                Recording approval updates CausalX AI&apos;s internal audit log only. Engineers execute verified changes via their standard change-management workflow.
              </p>
            </div>

            <div className="panel-card p-5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#172B4D] mb-3">
                Approval Audit History ({approvals.length})
              </h4>
              {approvals.length === 0 ? (
                <p className="text-xs text-[#526579]">No decisions recorded yet.</p>
              ) : (
                <div className="space-y-2">
                  {approvals.map((a) => (
                    <div key={a.id} className="panel-soft p-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <StatusBadge value={a.decision} />
                        <span className="text-[10px] font-mono text-[#526579] tabular-nums">
                          {new Date(a.created_at).toLocaleString()}
                        </span>
                      </div>
                      <div className="font-semibold text-[#172B4D] mt-1.5">{a.reviewer}</div>
                      {a.comments && <div className="text-[#526579] mt-0.5 leading-relaxed">{a.comments}</div>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
};
