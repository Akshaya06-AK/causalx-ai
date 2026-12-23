import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Play, Upload, FileJson, ShieldCheck } from 'lucide-react';
import { api } from '../api/client';
import type { ScenarioSummary, SeverityLevel } from '../types';

export const NewInvestigationPage: React.FC = () => {
  const navigate = useNavigate();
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
    api.listScenarios().then((list) => {
      setScenarios(list);
      if (list.length > 0 && !selectedScenarioId) {
        applyScenario(list[0]);
      }
    }).catch((e) => setError(e instanceof Error ? e.message : 'Failed to load scenarios'));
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
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0b1f3a]">New Incident Investigation</h1>
        <p className="text-sm text-slate-600 mt-1">
          Submit an abnormal platform signal and bind a read-only evidence dataset (or upload a brand-new JSON scenario without modifying agent code).
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}
      {uploadedInfo && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{uploadedInfo}</div>
      )}

      <form onSubmit={handleSubmit} className="panel-card p-6 space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1.5">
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
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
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
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1.5">
              Upload Custom Evidence JSON
            </label>
            <label className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-cyan-500 bg-cyan-50/40 px-3 py-2 text-xs font-semibold text-cyan-800 hover:bg-cyan-50 cursor-pointer">
              <Upload className="h-4 w-4" />
              <span>Upload .json Scenario Bundle</span>
              <input type="file" accept=".json,application/json" onChange={handleUpload} className="hidden" />
            </label>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1.5">
            Incident Signal Title
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            placeholder="e.g., Silent null spike in billing_mart.weight_kg"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1.5">
            Incident Description / Abnormal Signal Details
          </label>
          <textarea
            rows={4}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            required
            placeholder="Describe what anomaly or alert was observed..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1.5">
              Incident Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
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
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wide mb-1.5">
              Declared Severity
            </label>
            <select
              value={severity}
              onChange={(e) => setSeverity(e.target.value as SeverityLevel)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </select>
          </div>
        </div>

        <div className="rounded-lg bg-slate-50 border border-slate-200 p-3.5 flex items-start gap-2.5 text-xs text-slate-600">
          <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
          <div>
            All uploaded datasets are inspected strictly through <span className="font-mono font-semibold">read_only</span> adapters
            with automated credential masking and prompt-injection neutralization.
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-lg bg-[#0b1f3a] px-5 py-2 text-sm font-semibold text-white hover:bg-[#112d52] disabled:opacity-50 cursor-pointer"
          >
            <Play className="h-4 w-4 text-cyan-300" />
            {submitting ? 'Launching Agents...' : 'Start Autonomous Investigation'}
          </button>
        </div>
      </form>

      <div className="panel-card p-5">
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-2 mb-2">
          <FileJson className="h-4 w-4 text-cyan-700" />
          Custom Dataset Schema Tip
        </h2>
        <p className="text-xs text-slate-600 leading-relaxed">
          Any uploaded JSON containing <code className="font-mono bg-slate-100 px-1 rounded">scenario_id</code>, optional{' '}
          <code className="font-mono bg-slate-100 px-1 rounded">metrics</code>, <code className="font-mono bg-slate-100 px-1 rounded">logs</code>,{' '}
          <code className="font-mono bg-slate-100 px-1 rounded">schemas</code>, <code className="font-mono bg-slate-100 px-1 rounded">configs</code>,{' '}
          <code className="font-mono bg-slate-100 px-1 rounded">commits</code>, <code className="font-mono bg-slate-100 px-1 rounded">data_quality</code>,{' '}
          <code className="font-mono bg-slate-100 px-1 rounded">auth_audit</code>, and <code className="font-mono bg-slate-100 px-1 rounded">service_topology</code>{' '}
          is investigated autonomously without code changes.
        </p>
      </div>
    </div>
  );
};
