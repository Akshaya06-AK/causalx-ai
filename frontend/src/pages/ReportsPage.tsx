import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FileJson,
  FileText,
  RotateCcw,
  Search,
} from 'lucide-react';
import { api } from '../api/client';
import type { IncidentSummary } from '../types';
import { StatusBadge } from '../components/StatusBadge';
import { PageHeader } from '../components/PageHeader';
import { useLocalProfile } from '../hooks/useLocalProfile';

type SortKey = 'incident_id' | 'title' | 'incident_type' | 'confidence' | 'approval_status' | 'updated_at';

export const ReportsPage: React.FC = () => {
  const navigate = useNavigate();
  const { profile } = useLocalProfile();

  const [incidents, setIncidents] = useState<IncidentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [approvalFilter, setApprovalFilter] = useState('all');
  const [sortKey, setSortKey] = useState<SortKey>('updated_at');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const pageSize = profile.historyPageSize;

  useEffect(() => {
    setLoading(true);
    api
      .listIncidents(200)
      .then((list) =>
        setIncidents(
          list.filter((i) =>
            ['diagnosed', 'false_positive', 'inconclusive', 'insufficient_evidence'].includes(i.status),
          ),
        ),
      )
      .catch((e) => setError(e instanceof Error ? e.message : 'Unable to load reports'))
      .finally(() => setLoading(false));
  }, []);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir(key === 'confidence' || key === 'updated_at' ? 'desc' : 'asc');
    }
    setPage(1);
  };

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return incidents
      .filter((i) => {
        if (q) {
          const hay = `${i.incident_id} ${i.title} ${i.incident_type || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        if (approvalFilter !== 'all' && i.approval_status.toLowerCase() !== approvalFilter) return false;
        return true;
      })
      .sort((a, b) => {
        let cmp = 0;
        if (sortKey === 'confidence') cmp = (a.confidence ?? -1) - (b.confidence ?? -1);
        else cmp = String(a[sortKey] || '').localeCompare(String(b[sortKey] || ''));
        return sortDir === 'asc' ? cmp : -cmp;
      });
  }, [incidents, searchQuery, approvalFilter, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginated = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) return <ArrowUpDown className="h-3 w-3 text-[#94A3B8]" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="h-3 w-3 text-[#3977D5]" />
    ) : (
      <ArrowDown className="h-3 w-3 text-[#3977D5]" />
    );
  };

  const rowPad = profile.compactTables ? 'py-2' : 'py-3';
  const hasFilters = Boolean(searchQuery.trim()) || approvalFilter !== 'all';

  return (
    <div className="space-y-4">
      <PageHeader
        title="Investigation Reports"
        subtitle="Download complete, evidence-backed JSON and PDF forensics reports including timeline, hypotheses, calibrated confidence, missing evidence, rollback plans, and human approval status."
        icon={<FileText className="h-5 w-5" />}
      />

      {error && (
        <div className="rounded-[10px] border border-[#F0C6D4] bg-[#FCECF1] px-4 py-3 text-sm text-[#912C4E]">
          {error}
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <section className="panel-card p-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#526579]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search reports by Incident ID, title, or classification..."
              className="control-input h-9 w-full pl-9 pr-3 text-xs placeholder:text-[#94A3B8]"
            />
          </div>

          <select
            value={approvalFilter}
            onChange={(e) => {
              setApprovalFilter(e.target.value);
              setPage(1);
            }}
            className="control-input h-9 px-3 text-xs font-medium sm:w-48"
            aria-label="Filter by approval status"
          >
            <option value="all">All Approval States</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="more_investigation">More Investigation</option>
            <option value="rejected">Rejected</option>
          </select>

          {hasFilters && (
            <button
              onClick={() => {
                setSearchQuery('');
                setApprovalFilter('all');
                setPage(1);
              }}
              className="h-9 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#D8EAE1] bg-[#F3FBF7] px-3 text-xs font-semibold text-[#526579] hover:text-[#172B4D] hover:bg-[#DFF2EA] cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
          )}
        </div>
      </section>

      <section className="panel-card overflow-hidden">
        <div className="px-4 py-3 border-b border-[#D8EAE1] flex items-center justify-between gap-2 bg-[#F3FBF7]">
          <h2 className="text-[13px] font-bold uppercase tracking-wider text-[#172B4D]">Exportable Forensics Reports</h2>
          <span className="text-xs font-medium text-[#526579] tabular-nums">
            {filtered.length} report(s) available
          </span>
        </div>

        {loading ? (
          <div className="p-10 text-center text-sm text-[#526579]">Loading exportable reports...</div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-semibold text-[#172B4D]">
              {incidents.length === 0
                ? 'No completed diagnoses available for export yet.'
                : 'No reports match your search or approval filter.'}
            </p>
            <p className="text-xs text-[#526579] mt-1">
              {incidents.length === 0
                ? 'Run an investigation from the Command Center to generate reports.'
                : 'Clear your search query or reset filters to view all reports.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#F3FBF7]/65 text-[10.5px] uppercase tracking-wider text-[#526579] border-b border-[#D8EAE1]">
                <tr>
                  <th className="px-4 py-3 text-left font-semibold whitespace-nowrap">
                    <button
                      onClick={() => toggleSort('incident_id')}
                      className="inline-flex items-center gap-1 hover:text-[#172B4D] cursor-pointer"
                    >
                      Incident ID {renderSortIcon('incident_id')}
                    </button>
                  </th>
                  <th className="px-4 py-3 text-left font-semibold min-w-[200px]">
                    <button
                      onClick={() => toggleSort('title')}
                      className="inline-flex items-center gap-1 hover:text-[#172B4D] cursor-pointer"
                    >
                      Title {renderSortIcon('title')}
                    </button>
                  </th>
                  <th className="px-4 py-3 text-left font-semibold whitespace-nowrap">
                    <button
                      onClick={() => toggleSort('incident_type')}
                      className="inline-flex items-center gap-1 hover:text-[#172B4D] cursor-pointer"
                    >
                      Classification {renderSortIcon('incident_type')}
                    </button>
                  </th>
                  <th className="px-4 py-3 text-right font-semibold whitespace-nowrap">
                    <button
                      onClick={() => toggleSort('confidence')}
                      className="inline-flex items-center gap-1 hover:text-[#172B4D] cursor-pointer"
                    >
                      Confidence {renderSortIcon('confidence')}
                    </button>
                  </th>
                  <th className="px-4 py-3 text-left font-semibold whitespace-nowrap">
                    <button
                      onClick={() => toggleSort('approval_status')}
                      className="inline-flex items-center gap-1 hover:text-[#172B4D] cursor-pointer"
                    >
                      Approval {renderSortIcon('approval_status')}
                    </button>
                  </th>
                  <th className="px-4 py-3 text-right font-semibold whitespace-nowrap">Exports</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D8EAE1]/75">
                {paginated.map((inc) => (
                  <tr key={inc.incident_id} className="hover:bg-[#F3FBF7]/80 transition-colors">
                    <td className={`px-4 ${rowPad} font-mono font-bold text-[#172B4D] whitespace-nowrap`}>
                      {inc.incident_id}
                    </td>
                    <td className={`px-4 ${rowPad} font-medium text-[#172B4D]`}>{inc.title}</td>
                    <td className={`px-4 ${rowPad} font-mono text-[11px] text-[#526579] whitespace-nowrap`}>
                      {inc.incident_type}
                    </td>
                    <td
                      className={`px-4 ${rowPad} text-right font-semibold text-[#172B4D] tabular-nums whitespace-nowrap`}
                    >
                      {inc.confidence != null ? `${(inc.confidence * 100).toFixed(1)}%` : '—'}
                    </td>
                    <td className={`px-4 ${rowPad} whitespace-nowrap`}>
                      <StatusBadge value={inc.approval_status} />
                    </td>
                    <td className={`px-4 ${rowPad} text-right whitespace-nowrap`}>
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => navigate(`/forensics?id=${encodeURIComponent(inc.incident_id)}`)}
                          className="h-8 inline-flex items-center gap-1 rounded-lg border border-[#D8EAE1] bg-[#FFFFFF] px-2.5 text-xs font-semibold text-[#3977D5] hover:bg-[#EAF3FF] hover:border-[#CFE0FB] transition-colors cursor-pointer"
                        >
                          View Details <ArrowRight className="h-3 w-3" />
                        </button>
                        <a
                          href={api.jsonReportUrl(inc.incident_id)}
                          download={`causalx-${inc.incident_id}.json`}
                          className="h-8 inline-flex items-center gap-1 rounded-lg border border-[#DCD2F8] bg-[#F1ECFF] px-2.5 text-xs font-semibold text-[#4E3299] hover:bg-[#E7DFFD] transition-colors"
                        >
                          <FileJson className="h-3.5 w-3.5 text-[#7254C7]" />
                          JSON
                        </a>
                        <a
                          href={api.pdfReportUrl(inc.incident_id)}
                          download={`causalx-${inc.incident_id}.pdf`}
                          className="h-8 inline-flex items-center gap-1 rounded-lg bg-[#3977D5] px-2.5 text-xs font-semibold text-white hover:bg-[#2F66BC] transition-colors"
                        >
                          <Download className="h-3.5 w-3.5" />
                          PDF
                        </a>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {filtered.length > 0 && (
          <div className="px-4 py-3 border-t border-[#D8EAE1] bg-[#F3FBF7] flex items-center justify-between text-xs text-[#526579]">
            <span className="tabular-nums">
              Page <strong className="text-[#172B4D]">{safePage}</strong> of{' '}
              <strong className="text-[#172B4D]">{totalPages}</strong>
            </span>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={safePage <= 1}
                className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[#D8EAE1] bg-[#FFFFFF] hover:bg-[#E8F7F1] disabled:opacity-40 cursor-pointer"
                aria-label="Previous page"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={safePage >= totalPages}
                className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[#D8EAE1] bg-[#FFFFFF] hover:bg-[#E8F7F1] disabled:opacity-40 cursor-pointer"
                aria-label="Next page"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
