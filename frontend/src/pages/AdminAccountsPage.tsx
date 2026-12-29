import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  RefreshCw,
  Shield,
  UserCheck,
  UserPlus,
  UserX,
  Users,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../contexts/AuthContext';
import type { AuthUser, UserRole } from '../types';
import { PageHeader } from '../components/PageHeader';

function generateTempPassword(length = 16): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*';
  const arr = new Uint32Array(length);
  window.crypto.getRandomValues(arr);
  return Array.from(arr, (n) => chars[n % chars.length]).join('');
}

export const AdminAccountsPage: React.FC = () => {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create reviewer form
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<UserRole>('reviewer');
  const [jobTitle, setJobTitle] = useState('Incident Reviewer');
  const [tempPassword, setTempPassword] = useState('');
  const [creating, setCreating] = useState(false);

  // Reset password modal
  const [resetTarget, setResetTarget] = useState<AuthUser | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [resetting, setResetting] = useState(false);

  const loadUsers = async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await api.listUsers();
      setUsers(list);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load reviewer accounts');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUsers();
  }, []);

  const flash = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 5000);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setCreating(true);
    try {
      const created = await api.createUser({
        name: name.trim(),
        email: email.trim(),
        role,
        job_title: jobTitle.trim() || 'Incident Reviewer',
        temporary_password: tempPassword,
      });
      setName('');
      setEmail('');
      setRole('reviewer');
      setJobTitle('Incident Reviewer');
      setTempPassword('');
      flash(`Created ${created.role} account '${created.email}'. Share the temporary password securely offline.`);
      await loadUsers();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to create account');
    } finally {
      setCreating(false);
    }
  };

  const handleToggleActive = async (target: AuthUser) => {
    setError(null);
    setNotice(null);
    try {
      const updated = await api.updateUser(target.id, { is_active: !target.is_active });
      flash(
        updated.is_active
          ? `Activated account '${updated.email}'.`
          : `Deactivated account '${updated.email}' and revoked active sessions.`,
      );
      await loadUsers();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to update account status');
    }
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setResetting(true);
    setError(null);
    try {
      await api.resetUserPassword(resetTarget.id, resetPassword);
      flash(`Temporary password reset for '${resetTarget.email}'. All active sessions revoked.`);
      setResetTarget(null);
      setResetPassword('');
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset password');
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Reviewer Account Management"
        subtitle="Admin-only provisioning for CausalX AI reviewer accounts. Public self-registration is disabled."
        icon={<Users className="h-5 w-5" />}
        actions={
          <>
            <span className="h-9 inline-flex items-center gap-1.5 rounded-lg bg-[#F1ECFF] border border-[#DCD2F8] px-3 text-xs font-semibold text-[#4E3299]">
              <Shield className="h-3.5 w-3.5" />
              Admin Only
            </span>
            <button
              onClick={loadUsers}
              className="h-9 inline-flex items-center gap-1.5 rounded-lg border border-[#D8EAE1] bg-[#FFFFFF] px-3 text-xs font-semibold text-[#172B4D] hover:bg-[#F3FBF7] cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5 text-[#526579]" />
              Refresh
            </button>
          </>
        }
      />

      {error && (
        <div className="rounded-[10px] border border-[#F0C6D4] bg-[#FCECF1] px-4 py-2.5 text-xs font-medium text-[#912C4E]">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-[10px] border border-[#BFE4D4] bg-[#FFFFFF] px-4 py-2.5 flex items-center gap-2 text-xs font-medium text-[#166047] shadow-sm">
          <CheckCircle2 className="h-4 w-4 text-[#2D9A72] shrink-0" />
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Create Reviewer Form */}
        <form onSubmit={handleCreate} className="lg:col-span-4 panel-card overflow-hidden">
          <div className="px-4 py-3.5 border-b border-[#D8EAE1] bg-[#F3FBF7]">
            <h2 className="text-[13px] font-bold uppercase tracking-wider text-[#172B4D] flex items-center gap-2">
              <UserPlus className="h-4 w-4 text-[#3977D5]" />
              Create Account
            </h2>
          </div>

          <div className="p-5 space-y-3.5">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#172B4D] mb-1">
                Full Name
              </label>
              <input
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Priya Nair"
                className="control-input h-9 w-full px-3 text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#172B4D] mb-1">
                Email Address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="priya@organization.com"
                className="control-input h-9 w-full px-3 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#172B4D] mb-1">
                  RBAC Role
                </label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className="control-input h-9 w-full px-2.5 text-xs font-medium"
                >
                  <option value="reviewer">Reviewer</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#172B4D] mb-1">
                  Job Title
                </label>
                <input
                  type="text"
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                  placeholder="SRE Lead"
                  className="control-input h-9 w-full px-2.5 text-xs"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-[#172B4D]">
                  Temporary Password
                </label>
                <button
                  type="button"
                  onClick={() => setTempPassword(generateTempPassword())}
                  className="text-[10.5px] font-semibold text-[#3977D5] hover:text-[#1F4F9E] cursor-pointer"
                >
                  Generate
                </button>
              </div>
              <input
                type="text"
                required
                minLength={10}
                value={tempPassword}
                onChange={(e) => setTempPassword(e.target.value)}
                placeholder="Min 10 characters"
                className="control-input h-9 w-full px-3 text-xs font-mono"
              />
              <p className="text-[10.5px] text-[#526579] mt-1">
                Hashed with Argon2id on the backend. Never stored or returned in plaintext.
              </p>
            </div>

            <button
              type="submit"
              disabled={creating}
              className="h-9 w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#3977D5] px-4 text-xs font-semibold text-white hover:bg-[#2F66BC] shadow-sm transition-colors disabled:opacity-55 cursor-pointer"
            >
              <UserPlus className="h-3.5 w-3.5" />
              {creating ? 'Creating...' : 'Create Reviewer Account'}
            </button>
          </div>
        </form>

        {/* Reviewer Accounts Table */}
        <section className="lg:col-span-8 panel-card overflow-hidden">
          <div className="px-4 py-3.5 border-b border-[#D8EAE1] bg-[#F3FBF7] flex items-center justify-between">
            <h2 className="text-[13px] font-bold uppercase tracking-wider text-[#172B4D]">
              Provisioned Accounts
            </h2>
            <span className="text-xs font-medium text-[#526579] tabular-nums">
              {users.length} account(s)
            </span>
          </div>

          {loading ? (
            <div className="p-10 text-center text-sm text-[#526579]">Loading accounts...</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#F3FBF7]/65 text-[10.5px] uppercase tracking-wider text-[#526579] border-b border-[#D8EAE1]">
                  <tr>
                    <th className="px-4 py-3 text-left font-semibold">User</th>
                    <th className="px-4 py-3 text-left font-semibold whitespace-nowrap">Role</th>
                    <th className="px-4 py-3 text-left font-semibold whitespace-nowrap">Status</th>
                    <th className="px-4 py-3 text-left font-semibold whitespace-nowrap">Last Login</th>
                    <th className="px-4 py-3 text-right font-semibold whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D8EAE1]/75">
                  {users.map((u) => {
                    const isSelf = currentUser?.id === u.id;
                    return (
                      <tr key={u.id} className="hover:bg-[#F3FBF7]/75 transition-colors">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-[#172B4D]">
                            {u.name}
                            {isSelf && (
                              <span className="ml-1.5 rounded bg-[#EAF3FF] border border-[#CFE0FB] px-1.5 py-0.5 text-[9.5px] font-bold text-[#1F4F9E]">
                                YOU
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-[#526579]">{u.email}</div>
                          <div className="text-[10.5px] text-[#526579]">{u.job_title}</div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10.5px] font-semibold uppercase ${
                              u.role === 'admin'
                                ? 'bg-[#F1ECFF] border-[#DCD2F8] text-[#4E3299]'
                                : 'bg-[#EAF3FF] border-[#CFE0FB] text-[#1F4F9E]'
                            }`}
                          >
                            {u.role}
                          </span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex flex-col gap-1 items-start">
                            <span
                              className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10.5px] font-semibold uppercase ${
                                u.is_active
                                  ? 'bg-[#E8F7F1] border-[#BFE4D4] text-[#166047]'
                                  : 'bg-[#FCECF1] border-[#F0C6D4] text-[#912C4E]'
                              }`}
                            >
                              {u.is_active ? 'Active' : 'Disabled'}
                            </span>
                            {u.must_change_password && (
                              <span className="text-[10px] font-medium text-[#7E5C10]">Temp password</span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-[#526579] whitespace-nowrap tabular-nums">
                          {u.last_login_at ? new Date(u.last_login_at).toLocaleString() : 'Never'}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setResetTarget(u);
                                setResetPassword(generateTempPassword());
                              }}
                              className="h-8 inline-flex items-center gap-1 rounded-lg border border-[#D8EAE1] bg-[#FFFFFF] px-2.5 text-[11px] font-semibold text-[#526579] hover:text-[#172B4D] hover:bg-[#F3FBF7] cursor-pointer"
                            >
                              <KeyRound className="h-3 w-3" />
                              Reset PW
                            </button>
                            <button
                              type="button"
                              disabled={isSelf}
                              onClick={() => handleToggleActive(u)}
                              title={isSelf ? 'Cannot deactivate your own account' : undefined}
                              className={`h-8 inline-flex items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors disabled:opacity-40 cursor-pointer ${
                                u.is_active
                                  ? 'border-[#F0C6D4] bg-[#FCECF1] text-[#912C4E] hover:bg-[#F9DDE6]'
                                  : 'border-[#BFE4D4] bg-[#E8F7F1] text-[#166047] hover:bg-[#D5F0E5]'
                              }`}
                            >
                              {u.is_active ? (
                                <>
                                  <UserX className="h-3 w-3" />
                                  Deactivate
                                </>
                              ) : (
                                <>
                                  <UserCheck className="h-3 w-3" />
                                  Activate
                                </>
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Reset Temporary Password Modal */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4" role="dialog" aria-modal="true">
          <div className="fixed inset-0 bg-[#172B4D]/25 backdrop-blur-[1.5px]" onClick={() => setResetTarget(null)} />
          <form onSubmit={handleResetSubmit} className="relative z-10 w-full max-w-md panel-card overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#D8EAE1] bg-[#F3FBF7] flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[#172B4D]">
                Reset Temporary Password
              </span>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="p-1 text-[#526579] hover:text-[#172B4D] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-xs text-[#526579]">
                Setting a new temporary password for{' '}
                <span className="font-mono font-semibold text-[#172B4D]">{resetTarget.email}</span> will immediately revoke all active sessions.
              </p>
              <div>
                <div className="flex justify-between mb-1">
                  <label className="text-[11px] font-bold uppercase text-[#172B4D]">New Temporary Password</label>
                  <button
                    type="button"
                    onClick={() => setResetPassword(generateTempPassword())}
                    className="text-[10.5px] font-semibold text-[#3977D5] cursor-pointer"
                  >
                    Regenerate
                  </button>
                </div>
                <input
                  type="text"
                  required
                  minLength={10}
                  value={resetPassword}
                  onChange={(e) => setResetPassword(e.target.value)}
                  className="control-input h-9 w-full px-3 text-xs font-mono"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="h-9 rounded-lg border border-[#D8EAE1] bg-[#F3FBF7] px-3.5 text-xs font-semibold text-[#526579] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={resetting}
                  className="h-9 rounded-lg bg-[#3977D5] px-4 text-xs font-semibold text-white hover:bg-[#2F66BC] cursor-pointer"
                >
                  {resetting ? 'Updating...' : 'Reset Password'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
