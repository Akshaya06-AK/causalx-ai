import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Activity, Bell, CheckCircle2, Clock3, ShieldCheck } from 'lucide-react';
import { api } from '../api/client';
import type { IncidentSummary } from '../types';

const DISMISSED_KEY = 'causalx_dismissed_notifications_v1';

interface NotificationItem {
  id: string;
  kind: 'approval' | 'active' | 'diagnosed';
  title: string;
  detail: string;
  to: string;
  timestamp: string;
}

function readDismissed(): string[] {
  try {
    const raw = window.localStorage.getItem(DISMISSED_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

export const NotificationsPopover: React.FC = () => {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [incidents, setIncidents] = useState<IncidentSummary[]>([]);
  const [dismissed, setDismissed] = useState<string[]>(() => readDismissed());
  const containerRef = useRef<HTMLDivElement>(null);

  const load = () => {
    api
      .listIncidents(50)
      .then(setIncidents)
      .catch(() => setIncidents([]));
  };

  useEffect(() => {
    load();
    const interval = window.setInterval(load, 20000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!open) return;
    load();
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const notifications = useMemo<NotificationItem[]>(() => {
    const items: NotificationItem[] = [];
    for (const inc of incidents) {
      if (['queued', 'investigating'].includes(inc.status)) {
        items.push({
          id: `active-${inc.incident_id}`,
          kind: 'active',
          title: `Active investigation: ${inc.incident_id}`,
          detail: inc.title,
          to: `/live?id=${encodeURIComponent(inc.incident_id)}`,
          timestamp: inc.updated_at || inc.created_at,
        });
      }
      if (
        ['diagnosed', 'false_positive', 'inconclusive', 'insufficient_evidence'].includes(inc.status) &&
        inc.approval_status === 'pending'
      ) {
        items.push({
          id: `apr-${inc.incident_id}`,
          kind: 'approval',
          title: `Pending approval: ${inc.incident_id}`,
          detail: `${inc.incident_type || inc.status} — human review required`,
          to: `/approvals?id=${encodeURIComponent(inc.incident_id)}`,
          timestamp: inc.updated_at || inc.created_at,
        });
      } else if (
        ['diagnosed', 'false_positive'].includes(inc.status) &&
        items.filter((x) => x.kind === 'diagnosed').length < 4
      ) {
        items.push({
          id: `diag-${inc.incident_id}`,
          kind: 'diagnosed',
          title: `Diagnosis ready: ${inc.incident_id}`,
          detail: `${inc.incident_type || inc.status}${inc.confidence != null ? ` (${(inc.confidence * 100).toFixed(1)}%)` : ''}`,
          to: `/forensics?id=${encodeURIComponent(inc.incident_id)}`,
          timestamp: inc.updated_at || inc.created_at,
        });
      }
    }
    return items.sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
  }, [incidents]);

  const visible = notifications.filter((n) => !dismissed.includes(n.id));
  const pendingCount = visible.filter((n) => n.kind === 'approval' || n.kind === 'active').length;

  const markAllSeen = () => {
    const next = Array.from(new Set([...dismissed, ...notifications.map((n) => n.id)]));
    setDismissed(next);
    try {
      window.localStorage.setItem(DISMISSED_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const resetSeen = () => {
    setDismissed([]);
    try {
      window.localStorage.removeItem(DISMISSED_KEY);
    } catch {
      // ignore
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="relative h-9 w-9 inline-flex items-center justify-center rounded-lg border border-[#D8EAE1] bg-[#FFFFFF] text-[#526579] hover:border-[#B7D7C8] hover:text-[#172B4D] transition-colors shadow-[0_1px_2px_rgba(23,43,77,0.03)] cursor-pointer"
        aria-label="Notifications"
      >
        <Bell className="h-4 w-4" />
        {pendingCount > 0 && (
          <span className="absolute -top-1 -right-1 h-4 min-w-[16px] px-1 rounded-full bg-[#3977D5] text-white text-[9.5px] font-bold flex items-center justify-center tabular-nums">
            {pendingCount > 9 ? '9+' : pendingCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-xl bg-[#FFFFFF] border border-[#D8EAE1] shadow-xl z-40 overflow-hidden">
          <div className="px-4 py-3 border-b border-[#D8EAE1] bg-[#F3FBF7] flex items-center justify-between">
            <div>
              <div className="text-xs font-bold text-[#172B4D]">Notifications</div>
              <div className="text-[10.5px] text-[#526579]">
                Live from pending approvals &amp; investigations
              </div>
            </div>
            <div className="flex items-center gap-2 text-[11px]">
              {visible.length > 0 && (
                <button
                  type="button"
                  onClick={markAllSeen}
                  className="font-semibold text-[#3977D5] hover:text-[#1F4F9E] cursor-pointer"
                >
                  Clear
                </button>
              )}
              {dismissed.length > 0 && (
                <button
                  type="button"
                  onClick={resetSeen}
                  className="font-semibold text-[#526579] hover:text-[#172B4D] cursor-pointer"
                >
                  Show all
                </button>
              )}
            </div>
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-[#D8EAE1]/70">
            {visible.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#526579]">
                No pending approvals or active investigation alerts.
              </div>
            ) : (
              visible.slice(0, 12).map((item) => {
                const Icon =
                  item.kind === 'approval' ? ShieldCheck : item.kind === 'active' ? Activity : CheckCircle2;
                const tone =
                  item.kind === 'approval'
                    ? 'bg-[#FFF7DF] border-[#EEDBA3] text-[#7E5C10]'
                    : item.kind === 'active'
                    ? 'bg-[#EAF3FF] border-[#CFE0FB] text-[#1F4F9E]'
                    : 'bg-[#E8F7F1] border-[#BFE4D4] text-[#166047]';
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      navigate(item.to);
                    }}
                    className="w-full px-4 py-3 flex items-start gap-3 text-left hover:bg-[#F3FBF7] transition-colors cursor-pointer"
                  >
                    <div className={`h-8 w-8 shrink-0 rounded-lg border flex items-center justify-center ${tone}`}>
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-[#172B4D] truncate">{item.title}</div>
                      <div className="text-[11px] text-[#526579] truncate mt-0.5">{item.detail}</div>
                      {item.timestamp && (
                        <div className="text-[10px] font-mono text-[#526579] mt-1 inline-flex items-center gap-1">
                          <Clock3 className="h-2.5 w-2.5" />
                          {new Date(item.timestamp).toLocaleString()}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
