import React from 'react';

const STYLES: Record<string, string> = {
  critical: 'bg-rose-50 text-rose-700 border-rose-200',
  high: 'bg-amber-50 text-amber-800 border-amber-200',
  medium: 'bg-sky-50 text-sky-700 border-sky-200',
  low: 'bg-slate-100 text-slate-600 border-slate-200',
  diagnosed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  false_positive: 'bg-cyan-50 text-cyan-800 border-cyan-200',
  investigating: 'bg-blue-50 text-blue-700 border-blue-200',
  queued: 'bg-blue-50 text-blue-700 border-blue-200',
  created: 'bg-slate-100 text-slate-600 border-slate-200',
  inconclusive: 'bg-amber-50 text-amber-800 border-amber-200',
  insufficient_evidence: 'bg-amber-50 text-amber-800 border-amber-200',
  error: 'bg-rose-50 text-rose-700 border-rose-200',
  supported: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  weak_alternative: 'bg-amber-50 text-amber-800 border-amber-200',
  unresolved: 'bg-sky-50 text-sky-700 border-sky-200',
  rejected: 'bg-rose-50 text-rose-700 border-rose-200',
  approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  pending: 'bg-amber-50 text-amber-800 border-amber-200',
  more_investigation: 'bg-sky-50 text-sky-700 border-sky-200',
};

export const StatusBadge: React.FC<{ value: string; className?: string }> = ({ value, className = '' }) => {
  const key = (value || 'unknown').toLowerCase();
  const style = STYLES[key] || 'bg-slate-100 text-slate-700 border-slate-200';
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide whitespace-nowrap ${style} ${className}`}
    >
      {value.replace(/_/g, ' ')}
    </span>
  );
};
