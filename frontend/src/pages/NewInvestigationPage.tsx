import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileJson, Play, PlusCircle, ShieldCheck, Upload } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../contexts/AuthContext';
import type { ScenarioSummary, SeverityLevel } from '../types';
import { PageHeader } from '../components/PageHeader';

export const NewInvestigationPage: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isDemo = user?.role === 'demo';
  const [scenarios, setScenarios] = useState<ScenarioSummary[]>([]);
  const [selectedScenarioId, setSelectedScenarioId] = useState<string>('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('auto_detect');
  const [severity, setSeverity] = useState<SeverityLevel>('high');
  const [uploadedInfo, setUploadedInfo] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .listScenarios()
      .then((list) => {
        setScenarios(list);
        if (list.length > 0 && !selectedScenarioId) {
          applyScenario(list[0]);
        }
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load scenarios'));
  }, []);

  const applyScenario = (sc: ScenarioSummary) => {
    setSelectedScenarioId(sc.scenario_id);
    setTitle(sc.signal_title);
    setDescription(sc.description);
    setCategory(sc.suggested_category);
    setSeverity(sc.severity);
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const saved = await api.uploadScenario(file);
      const updated = await api.listScenarios();
      setScenarios(updated);
      applyScenario(saved);
      setUploadedInfo(`Uploaded custom dataset '${saved.scenario_id}' (${saved.available_sources.length} sources).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) {
      setError('Title and incident description are required.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const inc = await api.createIncident({
        title: title.trim(),
        description: description.trim(),
        category,
        severity,
        scenario_id: selectedScenarioId || null,
      });
      await api.startInvestigation(inc.incident_id, false);
      navigate(`/live?id=${encodeURIComponent(inc.incident_id)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to launch investigation');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="New Incident Investigation"
        subtitle="Submit an abnormal platform signal and bind a read-only evidence dataset (or upload a brand-new JSON scenario without modifying agent code)."
        icon={<PlusCircle className="h-5 w-5" />}
      />

      {isDemo && (
        <div className="rounded-[10px] border border-[#EEDBA3] bg-[#FFF7DF] px-4 py-2.5 text-xs text-[#7E5C10]">
          <span className="font-bold">Shared Demo Account (Read-Only):</span> Uploading datasets and starting new investigations require a personal reviewer or admin account.
        </div>
      )}
      {error && (
        <div className="rounded-[10px] border border-[#F0C6D4] bg-[#FCECF1] px-4 py-3 text-sm text-[#912C4E]">
          {error}
        </div>
      )}
      {uploadedInfo && (
        <div className="rounded-[10px] border border-[#BFE4D4] bg-[#FFFFFF] px-4 py-3 text-sm text-[#166047] shadow-sm">
          {uploadedInfo}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
        <form onSubmit={handleSubmit} className="lg:col-span-2 panel-card p-5 flex flex-col gap-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-[#172B4D] uppercase tracking-wider mb-1.5">
                Select Evidence Dataset
              </label>
              <select
                value={selectedScenarioId}
                onChange={(e) => {
                  const sid = e.target.value;
                  setSelectedScenarioId(sid);
                  const match = scenarios.find((s) => s.scenario_id === sid);
                  if (match) applyScenario(match);
                }}
                className="control-input h-9 w-full px-3 text-sm"
              >
                <option value="">(Ad-hoc minimal signal — no dataset)</option>
                {scenarios.map((s) => (
                  <option key={s.scenario_id} value={s.scenario_id}>
                    {s.name} {s.is_custom ? '[uploaded]' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#172B4D] uppercase tracking-wider mb-1.5">
                Upload Custom Evidence JSON
              </label>
              <label
                className={`h-9 flex items-center justify-center gap-2 rounded-lg border border-dashed border-[#B7A4EB] bg-[#F1ECFF]/65 px-3 text-xs font-semibold text-[#4E3299] transition-colors ${
                  isDemo ? 'opacity-50 cursor-not-allowed' : 'hover:bg-[#F1ECFF] cursor-pointer'
                }`}
              >
                <Upload className="h-4 w-4 shrink-0" />
                <span className="truncate">Upload .json Scenario Bundle</span>
                <input type="file" accept=".json,application/json" disabled={isDemo} onChange={handleUpload} className="hidden" />
              </label>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#172B4D] uppercase tracking-wider mb-1.5">
              Incident Signal Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              placeholder="e.g., Silent null spike in billing_mart.weight_kg"
              className="control-input h-9 w-full px-3 text-sm placeholder:text-[#94A3B8]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#172B4D] uppercase tracking-wider mb-1.5">
              Incident Description / Abnormal Signal Details
            </label>
            <textarea
              rows={5}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              required
              placeholder="Describe what anomaly or alert was observed..."
              className="control-input w-full px-3 py-2.5 text-sm placeholder:text-[#94A3B8] resize-y"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-[#172B4D] uppercase tracking-wider mb-1.5">
                Incident Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="control-input h-9 w-full px-3 text-sm"
              >
                <option value="auto_detect">Auto-Detect Domain</option>
                <option value="data_pipeline">Data Pipeline / Schema</option>
                <option value="api_gateway">API / Rate Limiting</option>
                <option value="security_iam">Auth / IAM Permissions</option>
                <option value="infrastructure">Infrastructure / Config</option>
                <option value="analytics_sql">SQL / Transformation</option>
                <option value="source_data">Source Data Quality</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#172B4D] uppercase tracking-wider mb-1.5">
                Declared Severity
              </label>
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value as SeverityLevel)}
                className="control-input h-9 w-full px-3 text-sm"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </div>
          </div>

          <div className="mt-auto flex flex-wrap items-center justify-end gap-2.5 pt-4 border-t border-[#D8EAE1]">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="h-9 rounded-lg border border-[#D8EAE1] bg-[#F3FBF7] px-4 text-xs font-semibold text-[#526579] hover:bg-[#DFF2EA] hover:text-[#172B4D] transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || isDemo}
              className="h-9 inline-flex items-center gap-2 rounded-lg bg-[#3977D5] px-5 text-xs font-semibold text-white hover:bg-[#2F66BC] shadow-sm transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Play className="h-3.5 w-3.5" />
              {submitting ? 'Launching Agents...' : 'Start Autonomous Investigation'}
            </button>
          </div>
        </form>

        <div className="flex flex-col gap-4">
          <div className="panel-card p-5 space-y-2.5 border-l-4 border-l-[#2D9A72]">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#166047] flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              Read-Only Investigation Safeguards
            </h2>
            <p className="text-xs text-[#526579] leading-relaxed">
              All uploaded datasets are inspected strictly through{' '}
              <span className="font-mono font-semibold text-[#172B4D]">read_only</span> adapters with
              automated credential masking and prompt-injection neutralization.
            </p>
            <div className="panel-soft p-3 text-[11.5px] text-[#526579] space-y-1">
              <div>• No shell execution against targets</div>
              <div>• No production database writes</div>
              <div>• Human approval required before action</div>
            </div>
          </div>

          <div className="panel-card p-5 space-y-2.5 flex-1">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#172B4D] flex items-center gap-2">
              <FileJson className="h-4 w-4 text-[#B88B22] shrink-0" />
              Custom Dataset Schema Tip
            </h2>
            <p className="text-xs text-[#526579] leading-relaxed">
              Any uploaded JSON containing{' '}
              <code className="font-mono bg-[#F3FBF7] border border-[#D8EAE1] px-1 rounded text-[#172B4D]">
                scenario_id
              </code>{' '}
              plus optional source arrays is investigated autonomously without code changes:
            </p>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {[
                'metrics',
                'logs',
                'schemas',
                'configs',
                'commits',
                'data_quality',
                'auth_audit',
                'service_topology',
              ].map((key) => (
                <span
                  key={key}
                  className="rounded-md bg-[#FFF7DF] border border-[#EEDBA3] px-1.5 py-0.5 text-[10.5px] font-mono text-[#7E5C10]"
                >
                  {key}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
