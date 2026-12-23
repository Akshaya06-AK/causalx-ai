import React, { useEffect, useState } from 'react';
import { Download, FileJson, FileText } from 'lucide-react';
import { api } from '../api/client';
import type { IncidentSummary } from '../types';
import { StatusBadge } from '../components/StatusBadge';

export const ReportsPage: React.FC = () => {
  const [incidents, setIncidents] = useState<IncidentSummary[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .listIncidents()
      .then((list) =>
        setIncidents(
          list.filter((i) => ['diagnosed', 'false_positive', 'inconclusive', 'insufficient_evidence'].includes(i.status)),
        ),
      )
      .catch((e) => setError(e instanceof Error ? e.message : 'Unable to load reports'));
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0b1f3a] flex items-center gap-2">
          <FileText className="h-6 w-6 text-blue-700" />
          Investigation Reports
        </h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Download complete, evidence-backed JSON and PDF forensics reports including timeline, hypotheses, calibrated confidence, missing evidence, rollback plans, and human approval status.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}

      <div className="panel-card overflow-hidden">
        {incidents.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No completed diagnoses available for export yet. Run an investigation from the Command Center.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 text-left font-semibold">Incident ID</th>
                  <th className="px-4 py-3 text-left font-semibold">Title</th>
                  <th className="px-4 py-3 text-left font-semibold">Classification</th>
                  <th className="px-4 py-3 text-left font-semibold">Confidence</th>
                  <th className="px-4 py-3 text-left font-semibold">Approval</th>
                  <th className="px-4 py-3 text-right font-semibold">Exports</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {incidents.map((inc) => (
                  <tr key={inc.incident_id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs font-bold text-[#0b1f3a]">{inc.incident_id}</td>
                    <td className="px-4 py-3 font-medium text-slate-900">{inc.title}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700">{inc.incident_type}</td>
                    <td className="px-4 py-3 text-xs font-semibold text-slate-800">
                      {inc.confidence != null ? `${(inc.confidence * 100).toFixed(1)}%` : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge value={inc.approval_status} />
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                      <a
                        href={api.jsonReportUrl(inc.incident_id)}
                        download={`causalx-${inc.incident_id}.json`}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <FileJson className="h-3.5 w-3.5 text-cyan-700" />
                        JSON
                      </a>
                      <a
                        href={api.pdfReportUrl(inc.incident_id)}
                        download={`causalx-${inc.incident_id}.pdf`}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#0b1f3a] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#112d52]"
                      >
                        <Download className="h-3.5 w-3.5 text-cyan-300" />
                        PDF
                      </a>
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
