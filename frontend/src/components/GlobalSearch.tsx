import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FileText,
  GitBranch,
  Layers,
  Search,
  Database,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import type { EvidenceItem, IncidentSummary, ScenarioSummary } from '../types';
import { StatusBadge } from './StatusBadge';

interface EvidenceHit {
  incident_id: string;
  item: EvidenceItem;
}

export const GlobalSearch: React.FC = () => {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [incidents, setIncidents] = useState<IncidentSummary[]>([]);
  const [scenarios, setScenarios] = useState<ScenarioSummary[]>([]);
  const [evidenceHits, setEvidenceHits] = useState<EvidenceHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchingEvidence, setSearchingEvidence] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    Promise.all([api.listIncidents(100), api.listScenarios()])
      .then(([incs, scs]) => {
        setIncidents(incs);
        setScenarios(scs);
      })
      .catch(() => {
        setIncidents([]);
        setScenarios([]);
      })
      .finally(() => setLoading(false));

    window.setTimeout(() => inputRef.current?.focus(), 40);
  }, [open]);

  // Real evidence search across latest 6 incidents when user searches 2+ characters
  useEffect(() => {
    const q = query.trim().toLowerCase();
    if (!open || q.length < 2 || incidents.length === 0) {
      setEvidenceHits([]);
      return;
    }
    let cancelled = false;
    setSearchingEvidence(true);
    const targetIds = incidents.slice(0, 6).map((i) => i.incident_id);
    Promise.all(
      targetIds.map((id) =>
        api
          .getEvidence(id)
          .then((items) => items.map((item) => ({ incident_id: id, item })))
          .catch(() => [] as EvidenceHit[]),
      ),
    )
      .then((nested) => {
        if (cancelled) return;
        const flat = nested.flat();
        const filtered = flat
          .filter(
            ({ incident_id, item }) =>
              item.evidence_id.toLowerCase().includes(q) ||
              item.title.toLowerCase().includes(q) ||
              item.source_type.toLowerCase().includes(q) ||
              item.summary.toLowerCase().includes(q) ||
              incident_id.toLowerCase().includes(q),
          )
          .slice(0, 6);
        setEvidenceHits(filtered);
      })
      .finally(() => {
        if (!cancelled) setSearchingEvidence(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, query, incidents]);

  const q = query.trim().toLowerCase();

  const matchingIncidents = useMemo(() => {
    const list = !q
      ? incidents.slice(0, 5)
      : incidents.filter(
          (i) =>
            i.incident_id.toLowerCase().includes(q) ||
            i.title.toLowerCase().includes(q) ||
            (i.incident_type || '').toLowerCase().includes(q) ||
            i.status.toLowerCase().includes(q) ||
            (i.scenario_id || '').toLowerCase().includes(q),
        );
    return list.slice(0, 6);
  }, [incidents, q]);

  const matchingReports = useMemo(() => {
    const reportable = incidents.filter((i) =>
      ['diagnosed', 'false_positive', 'inconclusive', 'insufficient_evidence'].includes(i.status),
    );
    if (!q) return reportable.slice(0, 4);
    return reportable
      .filter(
        (i) =>
          i.incident_id.toLowerCase().includes(q) ||
          i.title.toLowerCase().includes(q) ||
          (i.incident_type || '').toLowerCase().includes(q),
      )
      .slice(0, 5);
  }, [incidents, q]);

  const matchingScenarios = useMemo(() => {
    if (!q) return [];
    return scenarios
      .filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          s.scenario_id.toLowerCase().includes(q) ||
          s.description.toLowerCase().includes(q),
      )
      .slice(0, 4);
  }, [scenarios, q]);

  const go = (to: string) => {
    setOpen(false);
    setQuery('');
    navigate(to);
  };

  const hasResults =
    matchingIncidents.length > 0 ||
    matchingReports.length > 0 ||
    evidenceHits.length > 0 ||
    matchingScenarios.length > 0;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="h-9 inline-flex items-center gap-2 rounded-lg border border-[#D8EAE1] bg-[#FFFFFF] px-2.5 sm:px-3 text-xs text-[#526579] hover:border-[#B7D7C8] hover:text-[#172B4D] transition-colors shadow-[0_1px_2px_rgba(23,43,77,0.03)] cursor-pointer"
        aria-label="Open global search"
      >
        <Search className="h-3.5 w-3.5 text-[#3977D5] shrink-0" />
        <span className="hidden md:inline">Search incidents, EV IDs, reports...</span>
        <kbd className="hidden xl:inline-flex items-center rounded bg-[#F3FBF7] border border-[#D8EAE1] px-1.5 py-0.5 text-[10px] font-mono text-[#526579]">
          Ctrl K
        </kbd>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] px-4"
          role="dialog"
          aria-modal="true"
          aria-label="Global search"
        >
          <div
            className="fixed inset-0 bg-[#172B4D]/25 backdrop-blur-[1.5px]"
            onClick={() => setOpen(false)}
          />
          <div className="relative z-10 w-full max-w-2xl rounded-xl bg-[#FFFFFF] border border-[#D8EAE1] shadow-2xl overflow-hidden">
            <div className="flex items-center gap-2.5 px-4 py-3 border-b border-[#D8EAE1] bg-[#F3FBF7]">
              <Search className="h-4 w-4 text-[#3977D5] shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search incident ID, title, EV-001, diagnosis, report, or scenario..."
                className="flex-1 bg-transparent text-sm text-[#172B4D] placeholder:text-[#94A3B8] focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="text-xs text-[#526579] hover:text-[#172B4D] cursor-pointer"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1 rounded-md text-[#526579] hover:bg-[#E8F7F1] hover:text-[#172B4D] cursor-pointer"
                aria-label="Close search"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-[62vh] overflow-y-auto p-3 space-y-4">
              {loading ? (
                <div className="py-8 text-center text-xs text-[#526579]">Loading workspace records...</div>
              ) : !hasResults ? (
                <div className="py-8 text-center text-sm text-[#526579]">
                  No matching incidents, evidence, reports, or scenarios found for{' '}
                  <span className="font-semibold text-[#172B4D]">"{query}"</span>.
                </div>
              ) : (
                <>
                  {matchingIncidents.length > 0 && (
                    <div>
                      <div className="px-2 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-[#526579]">
                        Incidents & Investigations
                      </div>
                      <div className="space-y-1">
                        {matchingIncidents.map((inc) => (
                          <button
                            key={inc.incident_id}
                            type="button"
                            onClick={() =>
                              go(
                                ['diagnosed', 'false_positive', 'inconclusive', 'insufficient_evidence'].includes(
                                  inc.status,
                                )
                                  ? `/forensics?id=${encodeURIComponent(inc.incident_id)}`
                                  : `/live?id=${encodeURIComponent(inc.incident_id)}`,
                              )
                            }
                            className="w-full flex items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-[#F3FBF7] transition-colors cursor-pointer"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <GitBranch className="h-4 w-4 text-[#3977D5] shrink-0" />
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-[#172B4D] truncate">
                                  <span className="font-mono text-[#3977D5] mr-1.5">{inc.incident_id}</span>
                                  {inc.title}
                                </div>
                                <div className="text-[11px] text-[#526579] font-mono truncate">
                                  {inc.incident_type || inc.status}
                                </div>
                              </div>
                            </div>
                            <StatusBadge value={inc.status} />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {evidenceHits.length > 0 && (
                    <div>
                      <div className="px-2 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-[#526579] flex items-center justify-between">
                        <span>Evidence Items (latest 6 investigations)</span>
                        {searchingEvidence && <span className="font-normal">searching...</span>}
                      </div>
                      <div className="space-y-1">
                        {evidenceHits.map(({ incident_id, item }) => (
                          <button
                            key={`${incident_id}-${item.evidence_id}`}
                            type="button"
                            onClick={() => go(`/forensics?id=${encodeURIComponent(incident_id)}`)}
                            className="w-full flex items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-[#F3FBF7] transition-colors cursor-pointer"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <Database className="h-4 w-4 text-[#7254C7] shrink-0" />
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-[#172B4D] truncate">
                                  <span className="font-mono text-[#4E3299] mr-1.5">{item.evidence_id}</span>
                                  {item.title}
                                </div>
                                <div className="text-[11px] text-[#526579] font-mono truncate">
                                  {incident_id} • {item.source_type}
                                </div>
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {matchingReports.length > 0 && (
                    <div>
                      <div className="px-2 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-[#526579]">
                        Reports (JSON / PDF)
                      </div>
                      <div className="space-y-1">
                        {matchingReports.map((rep) => (
                          <div
                            key={`rep-${rep.incident_id}`}
                            className="flex items-center justify-between gap-3 rounded-lg px-2.5 py-2 hover:bg-[#F3FBF7]"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <FileText className="h-4 w-4 text-[#2D9A72] shrink-0" />
                              <div className="text-xs font-medium text-[#172B4D] truncate">
                                <span className="font-mono text-[#166047] mr-1.5">{rep.incident_id}</span>
                                {rep.title}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <a
                                href={api.jsonReportUrl(rep.incident_id)}
                                download={`causalx-${rep.incident_id}.json`}
                                onClick={() => setOpen(false)}
                                className="rounded bg-[#F1ECFF] border border-[#DCD2F8] px-2 py-0.5 text-[10px] font-semibold text-[#4E3299] hover:bg-[#E7DFFD]"
                              >
                                JSON
                              </a>
                              <a
                                href={api.pdfReportUrl(rep.incident_id)}
                                download={`causalx-${rep.incident_id}.pdf`}
                                onClick={() => setOpen(false)}
                                className="rounded bg-[#EAF3FF] border border-[#CFE0FB] px-2 py-0.5 text-[10px] font-semibold text-[#1F4F9E] hover:bg-[#DCEBFF]"
                              >
                                PDF
                              </a>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {matchingScenarios.length > 0 && (
                    <div>
                      <div className="px-2 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-[#526579]">
                        Test Scenarios
                      </div>
                      <div className="space-y-1">
                        {matchingScenarios.map((sc) => (
                          <button
                            key={sc.scenario_id}
                            type="button"
                            onClick={() => go('/new')}
                            className="w-full flex items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-[#F3FBF7] transition-colors cursor-pointer"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <Layers className="h-4 w-4 text-[#B88B22] shrink-0" />
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-[#172B4D] truncate">{sc.name}</div>
                                <div className="text-[11px] text-[#526579] font-mono truncate">
                                  {sc.scenario_id} • {sc.available_sources.length} sources
                                </div>
                              </div>
                            </div>
                            <StatusBadge value={sc.severity} />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
