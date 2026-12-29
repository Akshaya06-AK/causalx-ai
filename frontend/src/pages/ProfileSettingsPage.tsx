import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BellOff,
  CheckCircle2,
  KeyRound,
  LogOut,
  RotateCcw,
  Save,
  Server,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  User,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../contexts/AuthContext';
import type { AvatarTone, HealthResponse } from '../types';
import { PageHeader } from '../components/PageHeader';
import { AVATAR_TONE_CLASSES, getInitials, useLocalProfile } from '../hooks/useLocalProfile';

const TONE_KEYS: AvatarTone[] = ['blue', 'mint', 'lavender', 'peach', 'rose'];

export const ProfileSettingsPage: React.FC = () => {
  const navigate = useNavigate();
  const { user, expiresAt, logout, refreshSession } = useAuth();
  const { profile, updateProfile, resetProfile } = useLocalProfile();

  // Local browser preferences (Demo/Reference only — NOT used for authentication)
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [email, setEmail] = useState(profile.email);
  const [role, setRole] = useState(profile.role);
  const [avatarTone, setAvatarTone] = useState<AvatarTone>(profile.avatarTone);
  const [historyPageSize, setHistoryPageSize] = useState<10 | 20 | 50>(profile.historyPageSize);
  const [compactTables, setCompactTables] = useState(profile.compactTables);

  // Real password change form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);

  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [health, setHealth] = useState<HealthResponse | null>(null);

  useEffect(() => {
    setDisplayName(profile.displayName);
    setEmail(profile.email);
    setRole(profile.role);
    setAvatarTone(profile.avatarTone);
    setHistoryPageSize(profile.historyPageSize);
    setCompactTables(profile.compactTables);
  }, [profile]);

  useEffect(() => {
    api.health().then(setHealth).catch(() => setHealth(null));
  }, []);

  const flash = (msg: string) => {
    setSavedMsg(msg);
    window.setTimeout(() => setSavedMsg(null), 4500);
  };

  const handleSavePrefs = (e: React.FormEvent) => {
    e.preventDefault();
    updateProfile({
      displayName: displayName.trim() || 'Local Reviewer',
      email: email.trim(),
      role: role.trim() || 'Incident Reviewer',
      avatarTone,
      historyPageSize,
      compactTables,
    });
    flash('Local browser preferences saved.');
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError(null);
    setPwBusy(true);
    try {
      await api.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      await refreshSession();
      flash('Password updated successfully. All other sessions have been signed out.');
    } catch (err) {
      setPwError(err instanceof Error ? err.message : 'Unable to update password.');
    } finally {
      setPwBusy(false);
    }
  };

  const handleSignOut = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const previewTone = AVATAR_TONE_CLASSES[avatarTone];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Profile & Workspace Preferences"
        subtitle="Inspect your authenticated backend session, change your password, and manage local display preferences."
        icon={<Settings className="h-5 w-5" />}
        actions={
          <button
            type="button"
            onClick={handleSignOut}
            className="h-9 inline-flex items-center gap-1.5 rounded-lg border border-[#F0C6D4] bg-[#FCECF1] px-3.5 text-xs font-semibold text-[#912C4E] hover:bg-[#F9DDE6] transition-colors cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        }
      />

      {user?.must_change_password && (
        <div className="rounded-[10px] border border-[#EEDBA3] bg-[#FFF7DF] px-4 py-2.5 text-xs text-[#7E5C10]">
          <span className="font-bold">Temporary password in use:</span> Please update your password below before continuing routine reviews.
        </div>
      )}

      {savedMsg && (
        <div className="rounded-[10px] border border-[#BFE4D4] bg-[#FFFFFF] px-4 py-2.5 flex items-center gap-2 text-xs font-medium text-[#166047] shadow-[0_1px_2px_rgba(23,43,77,0.04)]">
          <CheckCircle2 className="h-4 w-4 text-[#2D9A72] shrink-0" />
          {savedMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Left Column: Authenticated Account (Real Backend Session) + Change Password */}
        <div className="lg:col-span-7 flex flex-col gap-4">
          <section className="panel-card overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#D8EAE1] bg-[#F3FBF7] flex items-center justify-between gap-2">
              <h2 className="text-[13px] font-bold text-[#172B4D] uppercase tracking-wider flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#2D9A72]" />
                Authenticated Account
              </h2>
              <span className="rounded-md bg-[#E8F7F1] border border-[#BFE4D4] px-2 py-0.5 text-[10.5px] font-semibold text-[#166047]">
                Verified Session
              </span>
            </div>

            <div className="p-5 space-y-4">
              <div className="panel-soft p-4 flex flex-col sm:flex-row sm:items-center gap-4">
                <div
                  className={`h-[72px] w-[72px] rounded-2xl border-2 flex items-center justify-center text-2xl font-bold shrink-0 shadow-[0_2px_6px_rgba(23,43,77,0.06)] ${previewTone.bg} ${previewTone.text} ${previewTone.border}`}
                >
                  {getInitials(user?.name || 'User')}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-lg font-bold text-[#172B4D] leading-snug truncate">
                      {user?.name}
                    </span>
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[10.5px] font-semibold uppercase ${
                        user?.role === 'admin'
                          ? 'bg-[#F1ECFF] border-[#DCD2F8] text-[#4E3299]'
                          : user?.role === 'demo'
                          ? 'bg-[#FFF7DF] border-[#EEDBA3] text-[#7E5C10]'
                          : 'bg-[#EAF3FF] border-[#CFE0FB] text-[#1F4F9E]'
                      }`}
                    >
                      {user?.role === 'demo' ? 'demo (read-only)' : user?.role}
                    </span>
                  </div>
                  <div className="text-xs font-mono text-[#526579] mt-0.5 truncate">{user?.email}</div>
                  <div className="text-[11.5px] text-[#526579] mt-0.5 truncate">{user?.job_title}</div>
                </div>
              </div>

              <div className="divide-y divide-[#D8EAE1]/70 text-xs">
                <div className="flex items-center justify-between gap-2 pb-2.5">
                  <span className="text-[#526579]">Authentication Status</span>
                  <span className="font-semibold text-[#166047]">Authenticated (HttpOnly Cookie + CSRF)</span>
                </div>
                <div className="flex items-center justify-between gap-2 py-2.5">
                  <span className="text-[#526579]">Password Storage</span>
                  <span className="font-mono text-[11px] font-medium text-[#172B4D]">Argon2id (backend DB)</span>
                </div>
                <div className="flex items-center justify-between gap-2 py-2.5">
                  <span className="text-[#526579]">Session Expires</span>
                  <span className="font-mono text-[11px] text-[#172B4D] tabular-nums">
                    {expiresAt ? new Date(expiresAt).toLocaleString() : '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2.5">
                  <span className="text-[#526579]">Last Login</span>
                  <span className="font-mono text-[11px] text-[#172B4D] tabular-nums">
                    {user?.last_login_at ? new Date(user.last_login_at).toLocaleString() : 'Current session'}
                  </span>
                </div>
              </div>
            </div>
          </section>

          <form onSubmit={handleChangePassword} className="panel-card overflow-hidden flex-1 flex flex-col">
            <div className="px-5 py-3.5 border-b border-[#D8EAE1] bg-[#F3FBF7]">
              <h2 className="text-[13px] font-bold text-[#172B4D] uppercase tracking-wider flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#3977D5]" />
                Change Password
              </h2>
            </div>

            <div className="p-5 space-y-4 flex-1 flex flex-col">
              {user?.role === 'demo' && (
                <div className="rounded-lg border border-[#EEDBA3] bg-[#FFF7DF] px-3 py-2 text-xs text-[#7E5C10]">
                  Shared demo account password cannot be changed. Sign in with a personal account to update credentials.
                </div>
              )}
              {pwError && (
                <div className="rounded-lg border border-[#F0C6D4] bg-[#FCECF1] px-3 py-2 text-xs text-[#912C4E]">
                  {pwError}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#172B4D] mb-1.5">
                    Current Password
                  </label>
                  <input
                    type="password"
                    required
                    disabled={user?.role === 'demo'}
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Enter current password"
                    className="control-input h-9 w-full px-3 text-sm disabled:opacity-55"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#172B4D] mb-1.5">
                    New Password (min 10 chars)
                  </label>
                  <input
                    type="password"
                    required
                    disabled={user?.role === 'demo'}
                    minLength={10}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Enter new strong password"
                    className="control-input h-9 w-full px-3 text-sm disabled:opacity-55"
                  />
                </div>
              </div>
              <div className="mt-auto pt-3 border-t border-[#D8EAE1] flex justify-end">
                <button
                  type="submit"
                  disabled={pwBusy || user?.role === 'demo'}
                  className="h-9 inline-flex items-center gap-1.5 rounded-lg bg-[#3977D5] px-4 text-xs font-semibold text-white hover:bg-[#2F66BC] disabled:opacity-55 cursor-pointer"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  {pwBusy ? 'Updating...' : 'Update Password'}
                </button>
              </div>
            </div>
          </form>
        </div>

        {/* Right Column: Local Browser Preferences (Demo/Reference Only) + Live System Status */}
        <div className="lg:col-span-5 flex flex-col gap-4">
          <form onSubmit={handleSavePrefs} className="panel-card overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#D8EAE1] bg-[#F3FBF7] flex items-center justify-between gap-2">
              <h2 className="text-[13px] font-bold text-[#172B4D] uppercase tracking-wider flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-[#3977D5]" />
                Local Browser Preferences
              </h2>
              <span className="rounded-md bg-[#FFF7DF] border border-[#EEDBA3] px-2 py-0.5 text-[10px] font-semibold text-[#7E5C10]">
                Demo / Local Only
              </span>
            </div>

            <div className="p-5 space-y-3.5">
              <p className="text-[11px] text-[#526579] leading-relaxed">
                Stored only in <code className="font-mono">localStorage</code> for display styling and table density. Never replaces your authenticated account identity.
              </p>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10.5px] font-bold uppercase text-[#172B4D] mb-1">
                    Demo Label Name
                  </label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="control-input h-9 w-full px-2.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] font-bold uppercase text-[#172B4D] mb-1">
                    Demo Role Label
                  </label>
                  <input
                    type="text"
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    className="control-input h-9 w-full px-2.5 text-xs"
                  />
                </div>
              </div>

              <div>
                <span className="block text-[10.5px] font-bold uppercase text-[#172B4D] mb-1.5">
                  Avatar Accent Colour
                </span>
                <div className="grid grid-cols-5 gap-1.5">
                  {TONE_KEYS.map((key) => {
                    const t = AVATAR_TONE_CLASSES[key];
                    const active = avatarTone === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setAvatarTone(key)}
                        className={`h-8 inline-flex items-center justify-center rounded-lg border text-[10.5px] font-semibold cursor-pointer ${
                          active
                            ? `${t.bg} ${t.text} ${t.border} ring-2 ring-[#3977D5]/30`
                            : 'bg-[#FFFFFF] border-[#D8EAE1] text-[#526579] hover:bg-[#F3FBF7]'
                        }`}
                      >
                        {t.label.split(' ')[0]}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3">
                <label className="text-xs font-semibold text-[#172B4D]">History Page Size</label>
                <select
                  value={historyPageSize}
                  onChange={(e) => setHistoryPageSize(Number(e.target.value) as 10 | 20 | 50)}
                  className="control-input h-9 w-32 px-2.5 text-xs font-medium"
                >
                  <option value={10}>10 rows</option>
                  <option value={20}>20 rows</option>
                  <option value={50}>50 rows</option>
                </select>
              </div>

              <label className="panel-soft p-3 flex items-center justify-between gap-3 cursor-pointer">
                <div>
                  <div className="text-xs font-semibold text-[#172B4D]">Compact Table Rows</div>
                  <div className="text-[11px] text-[#526579]">Tighter vertical padding</div>
                </div>
                <input
                  type="checkbox"
                  checked={compactTables}
                  onChange={(e) => setCompactTables(e.target.checked)}
                  className="h-4 w-4 accent-[#3977D5]"
                />
              </label>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#D8EAE1]">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      resetProfile();
                      flash('Local preferences reset.');
                    }}
                    className="h-8 inline-flex items-center gap-1 rounded-lg border border-[#D8EAE1] bg-[#F3FBF7] px-2.5 text-[11px] font-semibold text-[#526579] hover:text-[#172B4D] cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Reset
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      try {
                        window.localStorage.removeItem('causalx_dismissed_notifications_v1');
                      } catch {
                        // ignore
                      }
                      flash('Dismissed notifications restored.');
                    }}
                    className="h-8 inline-flex items-center gap-1 rounded-lg border border-[#D8EAE1] bg-[#FFFFFF] px-2.5 text-[11px] font-semibold text-[#526579] hover:text-[#172B4D] cursor-pointer"
                  >
                    <BellOff className="h-3 w-3" />
                    Alerts
                  </button>
                </div>

                <button
                  type="submit"
                  className="h-8 inline-flex items-center gap-1.5 rounded-lg bg-[#EAF3FF] border border-[#CFE0FB] px-3 text-xs font-semibold text-[#1F4F9E] hover:bg-[#3977D5] hover:text-white hover:border-[#3977D5] transition-colors cursor-pointer"
                >
                  <Save className="h-3.5 w-3.5" />
                  Save Prefs
                </button>
              </div>
            </div>
          </form>

          <section className="panel-card overflow-hidden flex-1 flex flex-col">
            <div className="px-5 py-3.5 border-b border-[#D8EAE1] bg-[#F3FBF7] flex items-center justify-between gap-2">
              <h2 className="text-[13px] font-bold text-[#172B4D] uppercase tracking-wider flex items-center gap-2">
                <Server className="h-4 w-4 text-[#2D9A72]" />
                System Status
              </h2>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold ${
                  health?.status === 'ok'
                    ? 'bg-[#E8F7F1] border-[#BFE4D4] text-[#166047]'
                    : 'bg-[#FCECF1] border-[#F0C6D4] text-[#912C4E]'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    health?.status === 'ok' ? 'bg-[#2D9A72]' : 'bg-[#C85078]'
                  }`}
                />
                {health?.status === 'ok' ? 'Connected' : 'Offline'}
              </span>
            </div>
            <div className="p-5 divide-y divide-[#D8EAE1]/70 text-xs flex-1">
              <div className="flex items-center justify-between gap-2 pb-2">
                <span className="text-[#526579]">Reasoning Mode</span>
                <span className="font-mono text-[10.5px] font-semibold text-[#4E3299] bg-[#F1ECFF] border border-[#DCD2F8] rounded px-1.5 py-0.5">
                  {health?.reasoning_mode || 'unavailable'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 py-2">
                <span className="text-[#526579]">Read-Only Safeguard</span>
                <span className="font-semibold text-[#166047]">
                  {health ? (health.strict_read_only ? 'Enforced' : 'Off') : '—'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 pt-2">
                <span className="text-[#526579]">Local Demo Identity</span>
                <span className="inline-flex items-center gap-1 text-[#526579]">
                  <User className="h-3 w-3" />
                  Separate from Auth
                </span>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
