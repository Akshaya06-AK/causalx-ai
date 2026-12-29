import React from 'react';

const STYLES: Record<string, string> = {
  critical: 'bg-[#FCECF1] text-[#912C4E] border-[#F0C6D4]',
  high: 'bg-[#FFF2E6] text-[#944A18] border-[#F4D5B8]',
  medium: 'bg-[#EAF3FF] text-[#1F4F9E] border-[#CFE0FB]',
  low: 'bg-[#F3FBF7] text-[#526579] border-[#D8EAE1]',
  diagnosed: 'bg-[#E8F7F1] text-[#166047] border-[#BFE4D4]',
  false_positive: 'bg-[#F1ECFF] text-[#4E3299] border-[#DCD2F8]',
  investigating: 'bg-[#EAF3FF] text-[#1F4F9E] border-[#CFE0FB]',
  queued: 'bg-[#EAF3FF] text-[#1F4F9E] border-[#CFE0FB]',
  created: 'bg-[#F3FBF7] text-[#526579] border-[#D8EAE1]',
  inconclusive: 'bg-[#FFF7DF] text-[#7E5C10] border-[#EEDBA3]',
  insufficient_evidence: 'bg-[#FFF7DF] text-[#7E5C10] border-[#EEDBA3]',
  error: 'bg-[#FCECF1] text-[#912C4E] border-[#F0C6D4]',
  supported: 'bg-[#E8F7F1] text-[#166047] border-[#BFE4D4]',
  weak_alternative: 'bg-[#FFF7DF] text-[#7E5C10] border-[#EEDBA3]',
  unresolved: 'bg-[#F1ECFF] text-[#4E3299] border-[#DCD2F8]',
  rejected: 'bg-[#FCECF1] text-[#912C4E] border-[#F0C6D4]',
  approved: 'bg-[#E8F7F1] text-[#166047] border-[#BFE4D4]',
  pending: 'bg-[#FFF7DF] text-[#7E5C10] border-[#EEDBA3]',
  more_investigation: 'bg-[#EAF3FF] text-[#1F4F9E] border-[#CFE0FB]',
};

export const StatusBadge: React.FC<{ value: string; className?: string }> = ({ value, className = '' }) => {
  const key = (value || 'unknown').toLowerCase();
  const style = STYLES[key] || 'bg-[#F3FBF7] text-[#526579] border-[#D8EAE1]';
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide whitespace-nowrap leading-4 ${style} ${className}`}
    >
      {value.replace(/_/g, ' ')}
    </span>
  );
};
