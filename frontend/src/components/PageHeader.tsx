import React from 'react';

interface PageHeaderProps {
  title: string;
  subtitle: string;
  icon?: React.ReactNode;
  actions?: React.ReactNode;
}

export const PageHeader: React.FC<PageHeaderProps> = ({ title, subtitle, icon, actions }) => {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <div className="flex items-center gap-2.5">
          {icon && (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#FFFFFF] border border-[#D8EAE1] text-[#3977D5] shadow-[0_1px_2px_rgba(23,43,77,0.04)]">
              {icon}
            </div>
          )}
          <h1 className="text-[22px] font-bold tracking-tight text-[#172B4D] leading-snug">
            {title}
          </h1>
        </div>
        <p className="mt-1 text-[13.5px] text-[#526579] leading-relaxed max-w-3xl">{subtitle}</p>
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>
      )}
    </div>
  );
};
