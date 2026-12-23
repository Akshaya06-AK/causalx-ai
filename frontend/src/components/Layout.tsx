import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  Activity,
  FileText,
  GitBranch,
  PlusCircle,
  Radar,
  ShieldCheck,
  ShieldAlert,
} from 'lucide-react';
import type { HealthResponse } from '../types';

interface LayoutProps {
  health: HealthResponse | null;
  children: React.ReactNode;
}

const navItems = [
  { to: '/', label: 'Command Center', icon: Radar, end: true },
  { to: '/new', label: 'New Investigation', icon: PlusCircle },
  { to: '/live', label: 'Live Agent Reasoning', icon: Activity },
  { to: '/forensics', label: 'Forensics Workspace', icon: GitBranch },
  { to: '/approvals', label: 'Remediation Approval', icon: ShieldCheck },
  { to: '/reports', label: 'Investigation Reports', icon: FileText },
];

export const Layout: React.FC<LayoutProps> = ({ health, children }) => {
  return (
    <div className="flex min-h-screen bg-[#f4f7fb] text-slate-900">
      {/* Deep Navy Enterprise Sidebar */}
      <aside className="w-64 shrink-0 bg-[#0b1f3a] text-slate-200 flex flex-col border-r border-[#112d52]">
        <div className="px-5 py-5 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-lg bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center">
              <GitBranch className="h-5 w-5 text-cyan-300" />
            </div>
            <div>
              <div className="text-base font-bold tracking-tight text-white">CausalX AI</div>
              <div className="text-[11px] text-cyan-300/90 font-medium">Incident Forensics</div>
            </div>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-blue-600/90 text-white shadow-sm'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-2.5 text-xs">
          <div className="rounded-lg bg-white/5 border border-white/10 p-3">
            <div className="flex items-center gap-1.5 text-emerald-300 font-semibold mb-1">
              <ShieldAlert className="h-3.5 w-3.5" />
              <span>Read-Only Guarantee</span>
            </div>
            <p className="text-slate-300/90 leading-relaxed">
              No shell execution, no production writes, no auto-remediation. Human approval gate enforced.
            </p>
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-400 px-1">
            <span>Mode</span>
            <span className="font-mono text-cyan-300">
              {health?.reasoning_mode === 'deterministic_local'
                ? 'deterministic'
                : health?.reasoning_mode || 'connecting...'}
            </span>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 bg-white border-b border-slate-200/90 px-6 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3 text-sm">
            <span className="font-semibold text-[#0b1f3a]">IIT Madras FedEx SMART Center</span>
            <span className="text-slate-300">|</span>
            <span className="text-slate-600">Self-Healing Platform — Autonomous Multi-Agent Investigation</span>
          </div>
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              STRICT READ-ONLY
            </span>
            <span className="inline-flex items-center rounded-full bg-slate-100 border border-slate-200 px-2.5 py-1 text-[11px] font-mono text-slate-700">
              {health?.status === 'ok' ? `${health.scenarios_loaded} scenarios ready` : 'API offline'}
            </span>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
};
