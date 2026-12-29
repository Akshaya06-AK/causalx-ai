import React, { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { api } from './api/client';
import type { HealthResponse } from './types';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { CommandCenterPage } from './pages/CommandCenterPage';
import { NewInvestigationPage } from './pages/NewInvestigationPage';
import { LiveReasoningPage } from './pages/LiveReasoningPage';
import { ForensicsWorkspacePage } from './pages/ForensicsWorkspacePage';
import { RemediationApprovalPage } from './pages/RemediationApprovalPage';
import { ReportsPage } from './pages/ReportsPage';
import { HistoryPage } from './pages/HistoryPage';
import { ProfileSettingsPage } from './pages/ProfileSettingsPage';
import { AdminAccountsPage } from './pages/AdminAccountsPage';

const RequireAuth: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen bg-[#E8F7F1] flex items-center justify-center text-sm font-medium text-[#526579]">
        Verifying session...
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" state={{ from: `${location.pathname}${location.search}` }} replace />;
  }
  return <>{children}</>;
};

const RequireAdmin: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  if (user?.role !== 'admin') {
    return (
      <div className="panel-card p-8 text-center max-w-lg mx-auto mt-10 space-y-2">
        <div className="h-10 w-10 rounded-xl bg-[#FCECF1] border border-[#F0C6D4] text-[#912C4E] flex items-center justify-center mx-auto">
          <ShieldAlert className="h-5 w-5" />
        </div>
        <h2 className="text-base font-bold text-[#172B4D]">Administrator Access Required</h2>
        <p className="text-xs text-[#526579]">
          Your account role (<span className="font-mono font-semibold">{user?.role}</span>) does not have permission to manage reviewer accounts.
        </p>
      </div>
    );
  }
  return <>{children}</>;
};

const AppRoutes: React.FC = () => {
  const [health, setHealth] = useState<HealthResponse | null>(null);

  useEffect(() => {
    api.health().then(setHealth).catch(() => setHealth(null));
  }, []);

  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/*"
        element={
          <RequireAuth>
            <Layout health={health}>
              <Routes>
                <Route path="/" element={<CommandCenterPage />} />
                <Route path="/new" element={<NewInvestigationPage />} />
                <Route path="/live" element={<LiveReasoningPage />} />
                <Route path="/forensics" element={<ForensicsWorkspacePage />} />
                <Route path="/approvals" element={<RemediationApprovalPage />} />
                <Route path="/reports" element={<ReportsPage />} />
                <Route path="/history" element={<HistoryPage />} />
                <Route path="/settings" element={<ProfileSettingsPage />} />
                <Route
                  path="/admin/accounts"
                  element={
                    <RequireAdmin>
                      <AdminAccountsPage />
                    </RequireAdmin>
                  }
                />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Layout>
          </RequireAuth>
        }
      />
    </Routes>
  );
};

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
};

export default App;
