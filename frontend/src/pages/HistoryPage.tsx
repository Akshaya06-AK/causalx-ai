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
  History,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Search,
} from 'lucide-react';
import { api } from '../api/client';
import type { IncidentSummary } from '../types';
import { StatusBadge } from '../components/StatusBadge';
import { PageHeader } from '../components/PageHeader';
import { useLocalProfile } from '../hooks/useLocalProfile';

type SortKey = 'incident_id' | 'title' | 'severity' | 'confidence' | 'status' | 'created_at';

const SEVERITY_RANK: Record<string, number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
};

const REPORTABLE_STATUSES = new Set([
  'diagnosed',
  'false_positive',
  'inconclusive',
  'insufficient_evidence',
]);

export const HistoryPage: React.FC = () => {
  const navigate = useNavigate();
  const { profile } = useLocalProfile();

  const [incidents, setIncidents] = useState<IncidentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [severityFilter, setSeverityFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState<'all' | 'today' | '7d' | '30d'>('all');
  const [sortKey, setSortKey] = useState<SortKey>('created_at');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [pageSize, setPageSize] = useState<number>(profile.historyPageSize);
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPageSize(profile.historyPageSize);
  }, [profile.historyPageSize]);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await api.listIncidents(200);
      setIncidents(list);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load investigation history');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'created_at' || key === 'confidence' || key === 'severity' ? 'desc' : 'asc');
    }
    setPage(1);
  };

  const uniqueStatuses = useMemo(() => {
    const s = new Set(incidents.map((i) => i.status));
    return Array.from(s).sort();
  }, [incidents]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const now = Date.now();
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    return incidents
      .filter((inc) => {
        if (q) {
          const hay = `${inc.incident_id} ${inc.title} ${inc.incident_type || ''} ${inc.scenario_id || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        if (severityFilter !== 'all' && inc.severity.toLowerCase() !== severityFilter) return false;
        if (statusFilter !== 'all' && inc.status.toLowerCase() !== statusFilter) return false;
        if (dateFilter !== 'all') {
          const ts = new Date(inc.created_at).getTime();
          if (!Number.isFinite(ts)) return false;
          if (dateFilter === 'today' && ts < startOfToday.getTime()) return false;
          if (dateFilter === '7d' && now - ts > 7 * 86400_000) return false;
          if (dateFilter === '30d' && now - ts > 30 * 86400_000) return false;
        }
        return true;
      })
      .sort((a, b) => {
        let cmp = 0;
        if (sortKey === 'severity') {
          cmp = (SEVERITY_RANK[a.severity.toLowerCase()] || 0) - (SEVERITY_RANK[b.severity.toLowerCase()] || 0);
        } else if (sortKey === 'confidence') {
          cmp = (a.confidence ?? -1) - (b.confidence ?? -1);
        } else if (sortKey === 'created_at') {
          cmp = (a.created_at || '').localeCompare(b.created_at || '');
        } else {
          cmp = String(a[sortKey] || '').localeCompare(String(b[sortKey] || ''));
        }
        return sortDir === 'asc' ? cmp : -cmp;
      });
  }, [incidents, searchQuery, severityFilter, statusFilter, dateFilter, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginated = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const hasActiveFilters =
    Boolean(searchQuery.trim()) || severityFilter !== 'all' || statusFilter !== 'all' || dateFilter !== 'all';

  const resetFilters = () => {
    setSearchQuery('');
    setSeverityFilter('all');
    setStatusFilter('all');
    setDateFilter('all');
    setPage(1);
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) return <ArrowUpDown className="h-3 w-3 text-[#94A3B8]" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="h-3 w-3 text-[#3977D5]" />
    ) : (
      <ArrowDown className="h-3 w-3 text-[#3977D5]" />
    );
  };

  const rowPad = profile.compactTables ? 'py-2' : 'py-3';

  return (
    <div className="space-y-4">
      <PageHeader
        title="Investigation Evaluation History"
        subtitle="Complete searchable, filterable archive of every recorded autonomous investigation and diagnosis."
        icon={<History className="h-5 w-5" />}
        actions={
          <>
            <button
              onClick={load}
              className="h-9 inline-flex items-center gap-1.5 rounded-lg border border-[#D8EAE1] bg-[#FFFFFF] px-3 text-xs font-semibold text-[#172B4D] hover:bg-[#F3FBF7] cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5 text-[#526579]" />
              Refresh
            </button>
            <button
              onClick={() => navigate('/new')}
              className="h-9 inline-flex items-center gap-1.5 rounded-lg bg-[#3977D5] px-4 text-xs font-semibold text-white hover:bg-[#2F66BC] shadow-sm cursor-pointer"
            >
              <PlusCircle className="h-3.5 w-3.5" />
              New Investigation
            </button>
          </>
        }
      />

      {error && (
        <div className="rounded-[10px] border border-[#F0C6D4] bg-[#FCECF1] px-4 py-3 text-sm text-[#912C4E]">
          {error}
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <section className="panel-card p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-center">
          <div className="relative lg:col-span-5">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#526579]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search by Incident ID, title, diagnosis, or scenario..."
              className="control-input h-9 w-full pl-9 pr-3 text-xs placeholder:text-[#94A3B8]"
            />
          </div>

          <div className="lg:col-span-2">
            <select
              value={severityFilter}
              onChange={(e) => {
                setSeverityFilter(e.target.value);
                setPage(1);
              }}
              className="control-input h-9 w-full px-2.5 text-xs font-medium"
              aria-label="Filter by severity"
            >
              <option value="all">All Severities</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </div>

          <div className="lg:col-span-2">
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="control-input h-9 w-full px-2.5 text-xs font-medium"
              aria-label="Filter by status"
            >
              <option value="all">All Statuses</option>
              {uniqueStatuses.map((st) => (
                <option key={st} value={st}>
                  {st.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <select
              value={dateFilter}
              onChange={(e) => {
                setDateFilter(e.target.value as 'all' | 'today' | '7d' | '30d');
                setPage(1);
              }}
              className="control-input h-9 w-full px-2.5 text-xs font-medium"
              aria-label="Filter by date range"
            >
              <option value="all">All Dates</option>
              <option value="today">Today</option>
              <option value="7d">Last 7 Days</option>
              <option value="30d">Last 30 Days</option>
            </select>
          </div>

          <div className="lg:col-span-1 flex lg:justify-end">
            <button
              type="button"
              onClick={resetFilters}
              disabled={!hasActiveFilters}
              className="h-9 w-full lg:w-auto inline-flex items-center justify-center gap-1 rounded-lg border border-[#D8EAE1] bg-[#F3FBF7] px-2.5 text-xs font-semibold text-[#526579] hover:text-[#172B4D] hover:bg-[#DFF2EA] disabled:opacity-45 cursor-pointer"
              title="Reset filters"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="lg:hidden">Reset</span>
            </button>
          </div>
        </div>
      </section>

      {/* Full History Table */}
      <section className="panel-card overflow-hidden">
        <div className="px-4 py-3 border-b border-[#D8EAE1] bg-[#F3FBF7] flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="font-semibold text-[#172B4D] tabular-nums">
            Showing {paginated.length} of {filtered.length} matching record(s)
            {filtered.length !== incidents.length && (
              <span className="font-normal text-[#526579]"> (from {incidents.length} total)</span>
            )}
          </div>
          <div className="flex items-center gap-2 text-[#526579]">
            <span>Rows:</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="control-input h-7 px-2 text-xs font-mono"
            >
              <option value={10}>10</option>
              <option value={20}>20</option>
              <option value={50}>50</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div className="p-10 text-center text-sm text-[#526579]">Loading investigation history...</div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-semibold text-[#172B4D]">
              {incidents.length === 0
                ? 'No investigations have been run yet.'
                : 'No records match your current search or filters.'}
            </p>
            <p className="text-xs text-[#526579] mt-1">
              {incidents.length === 0
                ? 'Start a new investigation to see evaluated runs appear here.'
                : 'Try clearing the search text or resetting the severity, status, or date filters.'}
            </p>
            {hasActiveFilters && (
              <button
                onClick={resetFilters}
                className="mt-4 h-8 inline-flex items-center gap-1.5 rounded-lg bg-[#EAF3FF] border border-[#CFE0FB] px-3 text-xs font-semibold text-[#1F4F9E] hover:bg-[#DCEBFF] cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Filters
              </button>
            )}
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
                      Incident Title {renderSortIcon('title')}
                    </button>
                  </th>
                  <th className="px-4 py-3 text-left font-semibold whitespace-nowrap">
                    <button
                      onClick={() => toggleSort('severity')}
                      className="inline-flex items-center gap-1 hover:text-[#172B4D] cursor-pointer"
                    >
                      Severity {renderSortIcon('severity')}
                    </button>
                  </th>
                  <th className="px-4 py-3 text-left font-semibold whitespace-nowrap">Diagnosis</th>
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
                      onClick={() => toggleSort('status')}
                      className="inline-flex items-center gap-1 hover:text-[#172B4D] cursor-pointer"
                    >
                      Status {renderSortIcon('status')}
                    </button>
                  </th>
                  <th className="px-4 py-3 text-left font-semibold whitespace-nowrap">
                    <button
                      onClick={() => toggleSort('created_at')}
                      className="inline-flex items-center gap-1 hover:text-[#172B4D] cursor-pointer"
                    >
                      Date {renderSortIcon('created_at')}
                    </button>
                  </th>
                  <th className="px-4 py-3 text-right font-semibold whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D8EAE1]/75">
                {paginated.map((inc) => {
                  const canExport = REPORTABLE_STATUSES.has(inc.status);
                  const detailsUrl = canExport
                    ? `/forensics?id=${encodeURIComponent(inc.incident_id)}`
                    : `/live?id=${encodeURIComponent(inc.incident_id)}`;
                  return (
                    <tr key={inc.incident_id} className="hover:bg-[#F3FBF7]/80 transition-colors">
                      <td className={`px-4 ${rowPad} font-mono font-semibold text-[#172B4D] whitespace-nowrap`}>
                        {inc.incident_id}
                      </td>
                      <td className={`px-4 ${rowPad}`}>
                        <div className="font-medium text-[#172B4D] leading-snug">{inc.title}</div>
                        <div className="text-[10.5px] font-mono text-[#526579] mt-0.5">
                          {inc.scenario_id || 'custom'} • {inc.reasoning_mode}
                        </div>
                      </td>
                      <td className={`px-4 ${rowPad} whitespace-nowrap`}>
                        <StatusBadge value={inc.severity} />
                      </td>
                      <td className={`px-4 ${rowPad} font-mono text-[11px] text-[#526579] whitespace-nowrap`}>
                        {inc.incident_type || '—'}
                      </td>
                      <td
                        className={`px-4 ${rowPad} text-right font-semibold text-[#172B4D] tabular-nums whitespace-nowrap`}
                      >
                        {inc.confidence != null ? `${(inc.confidence * 100).toFixed(1)}%` : '—'}
                      </td>
                      <td className={`px-4 ${rowPad} whitespace-nowrap`}>
                        <StatusBadge value={inc.status} />
                      </td>
                      <td className={`px-4 ${rowPad} font-mono text-[11px] text-[#526579] whitespace-nowrap tabular-nums`}>
                        {inc.created_at ? new Date(inc.created_at).toLocaleDateString() : '—'}
                      </td>
                      <td className={`px-4 ${rowPad} text-right whitespace-nowrap`}>
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            onClick={() => navigate(detailsUrl)}
                            className="h-8 inline-flex items-center gap-1 rounded-lg bg-[#FFFFFF] border border-[#D8EAE1] px-2.5 text-xs font-semibold text-[#3977D5] hover:bg-[#EAF3FF] hover:border-[#CFE0FB] transition-colors cursor-pointer"
                          >
                            View Details <ArrowRight className="h-3 w-3" />
                          </button>
                          {canExport && (
                            <>
                              <a
                                href={api.jsonReportUrl(inc.incident_id)}
                                download={`causalx-${inc.incident_id}.json`}
                                className="h-8 inline-flex items-center gap-1 rounded-lg border border-[#DCD2F8] bg-[#F1ECFF] px-2.5 text-xs font-semibold text-[#4E3299] hover:bg-[#E7DFFD] transition-colors"
                                title="Download JSON Report"
                              >
                                <FileJson className="h-3.5 w-3.5 text-[#7254C7]" />
                                JSON
                              </a>
                              <a
                                href={api.pdfReportUrl(inc.incident_id)}
                                download={`causalx-${inc.incident_id}.pdf`}
                                className="h-8 inline-flex items-center gap-1 rounded-lg bg-[#3977D5] px-2.5 text-xs font-semibold text-white hover:bg-[#2F66BC] transition-colors"
                                title="Download PDF Report"
                              >
                                <Download className="h-3.5 w-3.5" />
                                PDF
                              </a>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Footer */}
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
