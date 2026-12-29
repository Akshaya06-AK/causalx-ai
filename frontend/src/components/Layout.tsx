import React, { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  Activity,
  ChevronRight,
  FileText,
  GitBranch,
  History,
  Menu,
  PlusCircle,
  Radar,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import type { HealthResponse } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { GlobalSearch } from './GlobalSearch';
import { NotificationsPopover } from './NotificationsPopover';
import { ProfileMenu } from './ProfileMenu';

interface LayoutProps {
  health: HealthResponse | null;
  children: React.ReactNode;
}

interface NavItemDef {
  to: string;
  label: string;
  icon: React.FC<{ className?: string }>;
  end?: boolean;
}

const navItems: NavItemDef[] = [
  { to: '/', label: 'Command Center', icon: Radar, end: true },
  { to: '/new', label: 'New Investigation', icon: PlusCircle },
  { to: '/live', label: 'Live Agent Reasoning', icon: Activity },
  { to: '/forensics', label: 'Forensics Workspace', icon: GitBranch },
  { to: '/approvals', label: 'Remediation Approval', icon: ShieldCheck },
  { to: '/reports', label: 'Investigation Reports', icon: FileText },
];

const secondaryNavItems: NavItemDef[] = [
  { to: '/history', label: 'Evaluation History', icon: History },
  { to: '/settings', label: 'Profile & Settings', icon: Settings },
];

const adminNavItem: NavItemDef = {
  to: '/admin/accounts',
  label: 'User Accounts',
  icon: Users,
};

const allNavItems: NavItemDef[] = [...navItems, ...secondaryNavItems, adminNavItem];

export const Layout: React.FC<LayoutProps> = ({ health, children }) => {
  const location = useLocation();
  const { user } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const visibleSecondary = user?.role === 'admin' ? [...secondaryNavItems, adminNavItem] : secondaryNavItems;

  const currentNav =
    allNavItems.find((n) => (n.end ? location.pathname === n.to : location.pathname.startsWith(n.to))) ||
    navItems[0];

  const modeLabel = health?.reasoning_mode || 'connecting...';

  const renderNavLink = (item: { to: string; label: string; icon: React.FC<{ className?: string }>; end?: boolean }) => {
    const Icon = item.icon;
    return (
      <NavLink
        key={item.to}
        to={item.to}
        end={item.end}
        onClick={() => setMobileOpen(false)}
        className={({ isActive }) =>
          `group relative flex items-center gap-3 rounded-[10px] px-3 py-2 text-[13.5px] font-medium transition-all duration-150 ${
            isActive
              ? 'bg-[#FFFFFF] text-[#172B4D] border border-[#D8EAE1] shadow-[0_1px_3px_rgba(23,43,77,0.05)]'
              : 'text-[#526579] border border-transparent hover:bg-[#E8F7F1] hover:text-[#172B4D]'
          }`
        }
      >
        {({ isActive }) => (
          <>
            {isActive && (
              <span
                aria-hidden="true"
                className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-[#3977D5]"
              />
            )}
            <Icon
              className={`h-4 w-4 shrink-0 transition-colors ${
                isActive ? 'text-[#3977D5]' : 'text-[#526579] group-hover:text-[#172B4D]'
              }`}
            />
            <span className="truncate">{item.label}</span>
          </>
        )}
      </NavLink>
    );
  };

  const sidebarContent = (
    <>
      <div className="h-14 px-5 flex items-center justify-between border-b border-[#D8EAE1] shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-9 w-9 shrink-0 rounded-[10px] bg-[#EAF3FF] border border-[#CFE0FB] flex items-center justify-center">
            <GitBranch className="h-4.5 w-4.5 text-[#3977D5]" />
          </div>
          <div className="min-w-0 leading-tight">
            <div className="text-[15px] font-bold tracking-tight text-[#172B4D] truncate">CausalX AI</div>
            <div className="text-[11px] text-[#3977D5] font-medium truncate">Incident Forensics</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-[#526579] hover:bg-[#E8F7F1] hover:text-[#172B4D]"
          aria-label="Close navigation menu"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-4 overflow-y-auto space-y-5" aria-label="Main navigation">
        <div>
          <div className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-widest text-[#526579]">
            Workspace
          </div>
          <div className="space-y-1">{navItems.map(renderNavLink)}</div>
        </div>

        <div>
          <div className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-widest text-[#526579]">
            Manage
          </div>
          <div className="space-y-1">{visibleSecondary.map(renderNavLink)}</div>
        </div>
      </nav>

      <div className="p-4 border-t border-[#D8EAE1] space-y-3 text-xs shrink-0">
        <div className="rounded-[10px] bg-[#FFFFFF] border border-[#D8EAE1] p-3.5 shadow-[0_1px_2px_rgba(23,43,77,0.03)]">
          <div className="flex items-center gap-1.5 text-[#166047] font-semibold mb-1.5">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
            <span>Read-Only Guarantee</span>
          </div>
          <p className="text-[11.5px] text-[#526579] leading-relaxed">
            No shell execution, no production writes, no auto-remediation. Human approval gate enforced.
          </p>
        </div>

        <div className="flex items-center justify-between gap-2 px-1 text-[11px]">
          <span className="font-medium text-[#526579]">Engine</span>
          <span
            className="font-mono text-[10.5px] font-medium text-[#4E3299] bg-[#F1ECFF] border border-[#DCD2F8] rounded-md px-2 py-0.5 truncate"
            title={modeLabel}
          >
            {modeLabel}
          </span>
        </div>
      </div>
    </>
  );

  return (
    <div className="flex min-h-screen bg-[#E8F7F1] text-[#172B4D]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen bg-[#F3FBF7] flex-col border-r border-[#D8EAE1]">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#172B4D]/25 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex w-64 max-w-[82vw] flex-col bg-[#F3FBF7] border-r border-[#D8EAE1] shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0 bg-[#E8F7F1]">
        <header className="sticky top-0 z-30 h-14 bg-[#F3FBF7]/95 backdrop-blur-sm border-b border-[#D8EAE1] shrink-0">
          <div className="h-full w-full max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0 text-[13px]">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="lg:hidden p-1.5 -ml-1.5 rounded-lg text-[#526579] hover:bg-[#E8F7F1] hover:text-[#172B4D]"
                aria-label="Open navigation menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <span className="hidden xl:inline font-semibold text-[#526579] truncate">
                IIT Madras FedEx SMART Center
              </span>
              <ChevronRight className="hidden xl:inline h-3.5 w-3.5 text-[#94A3B8] shrink-0" />
              <span className="font-semibold text-[#172B4D] truncate">{currentNav.label}</span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <GlobalSearch />
              {user?.role === 'demo' && (
                <span className="hidden md:inline-flex items-center gap-1 h-9 rounded-lg bg-[#FFF7DF] border border-[#EEDBA3] px-2.5 text-[10.5px] font-semibold text-[#7E5C10] whitespace-nowrap">
                  DEMO • READ-ONLY
                </span>
              )}
              <span className="hidden lg:inline-flex items-center gap-1.5 h-9 rounded-lg bg-[#FFFFFF] border border-[#C6E8DA] px-2.5 text-[10.5px] font-semibold text-[#166047] shadow-[0_1px_2px_rgba(23,43,77,0.03)] whitespace-nowrap">
                <span className="h-1.5 w-1.5 rounded-full bg-[#2D9A72]" />
                READ-ONLY
              </span>
              <NotificationsPopover />
              <ProfileMenu />
            </div>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-5">
          {children}
        </main>
      </div>
    </div>
  );
};
