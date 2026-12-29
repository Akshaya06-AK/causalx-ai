import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, FileText, History, LogOut, Settings, ShieldCheck, Users } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { AVATAR_TONE_CLASSES, getInitials, useLocalProfile } from '../hooks/useLocalProfile';

export const ProfileMenu: React.FC = () => {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { profile } = useLocalProfile();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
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

  const tone = AVATAR_TONE_CLASSES[profile.avatarTone];
  const displayName = user?.name || 'Signed-in User';
  const roleLabel =
    user?.role === 'admin' ? 'Administrator' : user?.role === 'demo' ? 'Demo (Read-Only)' : 'Reviewer';
  const initials = getInitials(displayName);

  const go = (to: string) => {
    setOpen(false);
    navigate(to);
  };

  const handleSignOut = async () => {
    setOpen(false);
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="h-9 inline-flex items-center gap-2 rounded-lg border border-[#D8EAE1] bg-[#FFFFFF] pl-1.5 pr-2.5 hover:border-[#B7D7C8] transition-colors shadow-[0_1px_2px_rgba(23,43,77,0.03)] cursor-pointer"
        aria-label="Open account menu"
      >
        <span
          className={`h-6 w-6 rounded-md border flex items-center justify-center text-[10.5px] font-bold shrink-0 ${tone.bg} ${tone.text} ${tone.border}`}
        >
          {initials}
        </span>
        <span className="hidden sm:flex flex-col items-start leading-tight max-w-[128px]">
          <span className="text-[11.5px] font-semibold text-[#172B4D] truncate w-full">
            {displayName}
          </span>
          <span className="text-[9.5px] text-[#526579] truncate w-full">{roleLabel}</span>
        </span>
        <ChevronDown className="h-3.5 w-3.5 text-[#526579] shrink-0" />
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-72 rounded-xl bg-[#FFFFFF] border border-[#D8EAE1] shadow-xl z-40 overflow-hidden">
          <div className="p-4 border-b border-[#D8EAE1] bg-[#F3FBF7]">
            <div className="flex items-center gap-3">
              <div
                className={`h-10 w-10 rounded-lg border flex items-center justify-center text-sm font-bold shrink-0 ${tone.bg} ${tone.text} ${tone.border}`}
              >
                {initials}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-[#172B4D] truncate">{displayName}</div>
                <div className="text-xs text-[#526579] truncate">{user?.job_title || roleLabel}</div>
                <div className="text-[11px] text-[#526579] font-mono truncate mt-0.5">{user?.email}</div>
              </div>
            </div>
            <div
              className={`mt-3 inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold ${
                user?.role === 'demo'
                  ? 'bg-[#FFF7DF] border-[#EEDBA3] text-[#7E5C10]'
                  : 'bg-[#E8F7F1] border-[#BFE4D4] text-[#166047]'
              }`}
            >
              <ShieldCheck className="h-3 w-3" />
              {user?.role === 'demo' ? 'Shared Demo • Read-Only' : `Authenticated • ${roleLabel}`}
            </div>
          </div>

          <div className="p-1.5 space-y-0.5">
            <button
              type="button"
              onClick={() => go('/settings')}
              className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-[#172B4D] hover:bg-[#F3FBF7] cursor-pointer"
            >
              <Settings className="h-4 w-4 text-[#3977D5]" />
              Profile &amp; Settings
            </button>
            {user?.role === 'admin' && (
              <button
                type="button"
                onClick={() => go('/admin/accounts')}
                className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-[#172B4D] hover:bg-[#F3FBF7] cursor-pointer"
              >
                <Users className="h-4 w-4 text-[#7254C7]" />
                Manage User Accounts
              </button>
            )}
            <button
              type="button"
              onClick={() => go('/history')}
              className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-[#172B4D] hover:bg-[#F3FBF7] cursor-pointer"
            >
              <History className="h-4 w-4 text-[#526579]" />
              Evaluation History
            </button>
            <button
              type="button"
              onClick={() => go('/reports')}
              className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-[#172B4D] hover:bg-[#F3FBF7] cursor-pointer"
            >
              <FileText className="h-4 w-4 text-[#526579]" />
              Investigation Reports
            </button>
            <div className="my-1 border-t border-[#D8EAE1]" />
            <button
              type="button"
              onClick={handleSignOut}
              className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-semibold text-[#912C4E] hover:bg-[#FCECF1] cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              Sign Out
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
