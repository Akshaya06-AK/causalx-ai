import React, { useEffect, useState } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { api } from './api/client';
import type { HealthResponse } from './types';
import { Layout } from './components/Layout';
import { CommandCenterPage } from './pages/CommandCenterPage';
import { NewInvestigationPage } from './pages/NewInvestigationPage';
import { LiveReasoningPage } from './pages/LiveReasoningPage';
import { ForensicsWorkspacePage } from './pages/ForensicsWorkspacePage';
import { RemediationApprovalPage } from './pages/RemediationApprovalPage';
import { ReportsPage } from './pages/ReportsPage';

export const App: React.FC = () => {
  const [health, setHealth] = useState<HealthResponse | null>(null);

  useEffect(() => {
    api.health().then(setHealth).catch(() => setHealth(null));
  }, []);

  return (
    <BrowserRouter>
      <Layout health={health}>
        <Routes>
          <Route path="/" element={<CommandCenterPage />} />
          <Route path="/new" element={<NewInvestigationPage />} />
          <Route path="/live" element={<LiveReasoningPage />} />
          <Route path="/forensics" element={<ForensicsWorkspacePage />} />
          <Route path="/approvals" element={<RemediationApprovalPage />} />
          <Route path="/reports" element={<ReportsPage />} />
        </Routes>
      </Layout>
    </BrowserRouter>
  );
};

export default App;
