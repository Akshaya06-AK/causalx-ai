import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Check,
  Copy,
  Eye,
  EyeOff,
  GitBranch,
  Lock,
  LogIn,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import { useAuth } from '../contexts/AuthContext';
import type { HealthResponse } from '../types';

const DEMO_EMAIL = 'demo@causalx.ai';
const DEMO_PASSWORD = 'CausalXDemo@2026';

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, login, sessionNotice, clearSessionNotice } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [demoSubmitting, setDemoSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorKind, setErrorKind] = useState<'invalid' | 'disabled' | 'other'>('other');
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [copiedField, setCopiedField] = useState<'email' | 'password' | null>(null);

  const from = (location.state as { from?: string } | null)?.from || '/';

  useEffect(() => {
    if (user) navigate(from, { replace: true });
  }, [user, from, navigate]);

  useEffect(() => {
    api.health().then(setHealth).catch(() => setHealth(null));
  }, []);

  const copyValue = async (value: string, field: 'email' | 'password') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField((prev) => (prev === field ? null : prev)), 2000);
    } catch {
      setCopiedField(null);
    }
  };

  const performLogin = async (loginEmail: string, loginPassword: string, isDemo: boolean) => {
    clearSessionNotice();
    setError(null);
    if (isDemo) setDemoSubmitting(true);
    else setSubmitting(true);

    try {
      await login(loginEmail.trim(), loginPassword);
      navigate(from, { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 403 && err.message.toLowerCase().includes('disabled')) {
          setErrorKind('disabled');
        } else if (err.status === 401) {
          setErrorKind('invalid');
        } else {
          setErrorKind('other');
        }
        setError(err.message);
      } else {
        setErrorKind('other');
        setError('Unable to reach authentication server. Verify the backend is running.');
      }
    } finally {
      if (isDemo) setDemoSubmitting(false);
      else setSubmitting(false);
    }
  };

  const handlePersonalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await performLogin(email, password, false);
  };

  const handleDemoLogin = async () => {
    await performLogin(DEMO_EMAIL, DEMO_PASSWORD, true);
  };

  const busy = submitting || demoSubmitting;

  return (
    <div className="min-h-screen bg-[#E8F7F1] text-[#172B4D] flex flex-col justify-center items-center px-4 py-10">
      <div className="w-full max-w-[880px] space-y-4">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center">
          <div className="h-12 w-12 rounded-2xl bg-[#FFFFFF] border border-[#D8EAE1] shadow-[0_2px_8px_rgba(23,43,77,0.06)] flex items-center justify-center mb-3">
            <GitBranch className="h-6 w-6 text-[#3977D5]" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[#172B4D]">CausalX AI</h1>
          <p className="text-xs font-medium text-[#526579] mt-0.5">
            Autonomous Incident Forensics &amp; Root Cause Intelligence
          </p>
        </div>

        {/* Shared Session / Error Feedback */}
        {sessionNotice && !error && (
          <div className="rounded-[10px] border border-[#EEDBA3] bg-[#FFF7DF] px-4 py-2.5 flex items-center gap-2 text-xs text-[#7E5C10]">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{sessionNotice}</span>
          </div>
        )}

        {error && (
          <div
            className={`rounded-[10px] border px-4 py-2.5 flex items-start gap-2 text-xs ${
              errorKind === 'disabled'
                ? 'border-[#F4D5B8] bg-[#FFF2E6] text-[#944A18]'
                : 'border-[#F0C6D4] bg-[#FCECF1] text-[#912C4E]'
            }`}
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold">
                {errorKind === 'disabled'
                  ? 'Account Disabled'
                  : errorKind === 'invalid'
                  ? 'Invalid Credentials'
                  : 'Sign In Failed'}
              </div>
              <div className="mt-0.5">{error}</div>
            </div>
          </div>
        )}

        {/* Two Visually Separate Login Options */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
          {/* Option 1: Personal Login (Admin / Reviewer) */}
          <section className="panel-card overflow-hidden flex flex-col">
            <div className="px-5 py-3.5 border-b border-[#D8EAE1] bg-[#F3FBF7] flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[#172B4D] inline-flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5 text-[#3977D5]" />
                Personal Login
              </span>
              <span className="rounded-md bg-[#EAF3FF] border border-[#CFE0FB] px-2 py-0.5 text-[10px] font-semibold text-[#1F4F9E]">
                Admin / Reviewer
              </span>
            </div>

            <form onSubmit={handlePersonalSubmit} className="p-5 flex-1 flex flex-col gap-4">
              <div>
                <label
                  htmlFor="login-email"
                  className="block text-[11px] font-bold uppercase tracking-wider text-[#172B4D] mb-1.5"
                >
                  Email Address
                </label>
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="reviewer@organization.com"
                  className="control-input h-10 w-full px-3 text-sm"
                />
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-[11px] font-bold uppercase tracking-wider text-[#172B4D] mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPw ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="control-input h-10 w-full pl-3 pr-10 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#526579] hover:text-[#172B4D] cursor-pointer"
                    aria-label={showPw ? 'Hide password' : 'Show password'}
                  >
                    {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="mt-auto space-y-3 pt-1">
                <button
                  type="submit"
                  disabled={busy}
                  className="h-10 w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#3977D5] px-4 text-sm font-semibold text-white hover:bg-[#2F66BC] shadow-sm transition-colors disabled:opacity-55 cursor-pointer"
                >
                  <LogIn className="h-4 w-4" />
                  {submitting ? 'Verifying Credentials...' : 'Sign In with Personal Account'}
                </button>

                <div className="panel-soft p-3 text-[11px] text-[#526579] leading-relaxed">
                  Admin-provisioned accounts only. Public registration is disabled.
                </div>
              </div>
            </form>
          </section>

          {/* Option 2: Demo Login (Shared Demonstration Access — Strictly Read-Only) */}
          <section className="panel-card overflow-hidden flex flex-col border-[#BFE4D4]">
            <div className="px-5 py-3.5 border-b border-[#D8EAE1] bg-[#E8F7F1] flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[#166047] inline-flex items-center gap-1.5">
                <UserCheck className="h-3.5 w-3.5 text-[#2D9A72]" />
                Demo Login
              </span>
              <span className="rounded-md bg-[#FFF7DF] border border-[#EEDBA3] px-2 py-0.5 text-[10px] font-semibold text-[#7E5C10]">
                Shared • Read-Only
              </span>
            </div>

            <div className="p-5 flex-1 flex flex-col gap-3.5">
              <p className="text-xs text-[#526579] leading-relaxed">
                Explore the platform using the shared demonstration account. Authenticates through the backend with a dedicated read-only <code className="font-mono font-semibold text-[#172B4D]">demo</code> role.
              </p>

              {/* Demo ID */}
              <div className="flex items-center justify-between gap-2 rounded-lg border border-[#D8EAE1] bg-[#F3FBF7] px-3 py-2">
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#526579]">
                    Demo ID
                  </div>
                  <div className="font-mono text-xs font-bold text-[#172B4D] truncate select-all">
                    {DEMO_EMAIL}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => copyValue(DEMO_EMAIL, 'email')}
                  className="h-8 shrink-0 inline-flex items-center gap-1 rounded-lg border border-[#CFE0FB] bg-[#FFFFFF] px-2.5 text-[11px] font-semibold text-[#1F4F9E] hover:bg-[#EAF3FF] transition-colors cursor-pointer"
                  aria-label="Copy demo email"
                >
                  {copiedField === 'email' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#2D9A72]" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy
                    </>
                  )}
                </button>
              </div>

              {/* Demo Password */}
              <div className="flex items-center justify-between gap-2 rounded-lg border border-[#D8EAE1] bg-[#F3FBF7] px-3 py-2">
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#526579]">
                    Demo Password
                  </div>
                  <div className="font-mono text-xs font-bold text-[#172B4D] truncate select-all">
                    {DEMO_PASSWORD}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => copyValue(DEMO_PASSWORD, 'password')}
                  className="h-8 shrink-0 inline-flex items-center gap-1 rounded-lg border border-[#CFE0FB] bg-[#FFFFFF] px-2.5 text-[11px] font-semibold text-[#1F4F9E] hover:bg-[#EAF3FF] transition-colors cursor-pointer"
                  aria-label="Copy demo password"
                >
                  {copiedField === 'password' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#2D9A72]" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy
                    </>
                  )}
                </button>
              </div>

              <div className="mt-auto space-y-3 pt-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleDemoLogin}
                  className="h-10 w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#2D9A72] px-4 text-sm font-semibold text-white hover:bg-[#24825F] shadow-sm transition-colors disabled:opacity-55 cursor-pointer"
                >
                  <UserCheck className="h-4 w-4" />
                  {demoSubmitting ? 'Signing In to Demo...' : 'Login with Demo Account'}
                </button>

                <div className="rounded-lg border border-[#EEDBA3] bg-[#FFF7DF] p-3 text-[11px] text-[#7E5C10] leading-relaxed">
                  Shared demonstration access only. Admin tools, password changes, uploads, investigations, and approvals are strictly blocked.
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* Live System Status Strip */}
        <div className="panel-card px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#526579]">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[#166047]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#2D9A72]" />
            STRICT READ-ONLY • HttpOnly Session Auth
          </span>
          <span className="inline-flex items-center gap-2">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                health?.status === 'ok' ? 'bg-[#2D9A72]' : 'bg-[#C85078]'
              }`}
            />
            {health?.status === 'ok' ? (
              <span className="font-mono text-[#4E3299]">{health.reasoning_mode}</span>
            ) : (
              <span className="text-[#912C4E]">API offline</span>
            )}
          </span>
        </div>
      </div>
    </div>
  );
};
