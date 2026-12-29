export type SeverityLevel = 'low' | 'medium' | 'high' | 'critical';
export type ApprovalDecision = 'approved' | 'rejected' | 'more_investigation';

export interface HealthResponse {
  status: string;
  app: string;
  version: string;
  reasoning_mode: string;
  strict_read_only: boolean;
  redact_sensitive_data: boolean;
  scenarios_loaded: number;
}

export interface ScenarioSummary {
  scenario_id: string;
  name: string;
  description: string;
  suggested_category: string;
  severity: SeverityLevel;
  signal_title: string;
  available_sources: string[];
  missing_sources: string[];
  components_count: number;
  is_custom: boolean;
}

export interface IncidentSummary {
  incident_id: string;
  title: string;
  description: string;
  category: string;
  severity: string;
  scenario_id: string | null;
  status: string;
  incident_type: string | null;
  is_false_positive: boolean;
  confidence: number | null;
  approval_status: string;
  reasoning_mode: string;
  created_at: string;
  updated_at: string;
}

export interface ToolCallRecord {
  call_id: string;
  agent_name: string;
  tool_name: string;
  mode: 'read_only';
  source_system: string;
  parameters: Record<string, unknown>;
  status: 'success' | 'missing' | 'error';
  records_returned: number;
  evidence_ids: string[];
  rationale: string;
  duration_ms: number;
  timestamp: string;
}

export interface AgentEvent {
  id?: number;
  seq: number;
  agent_name: string;
  phase: string;
  action: string;
  summary: string;
  status: string;
  tool_calls: ToolCallRecord[];
  evidence_ids: string[];
  metadata: Record<string, unknown>;
  timestamp: string;
}

export interface EvidenceItem {
  evidence_id: string;
  source_type: string;
  source_system: string;
  title: string;
  timestamp: string;
  reliability_score: number;
  summary: string;
  raw_excerpt: Record<string, unknown>;
  security_flags: string[];
  redactions_applied: string[];
  collected_by_tool: string;
}

export interface MissingEvidenceItem {
  source_type: string;
  reason: string;
  impact_on_diagnosis: string;
  recommended_collection_step: string;
}

export interface EvidenceRelevanceItem {
  evidence_id: string;
  source_type: string;
  classification: 'direct_support' | 'indirect_support' | 'direct_contradiction' | 'irrelevant';
  reason: string;
}

export interface Hypothesis {
  hypothesis_id: string;
  category: string;
  title: string;
  statement: string;
  plausibility_rationale: string;
  priority_rank: number;
  status: 'supported' | 'weak_alternative' | 'unresolved' | 'rejected';
  score: number;
  supporting_evidence_ids: string[];
  direct_supporting_evidence_ids?: string[];
  indirect_evidence_ids?: string[];
  irrelevant_evidence_ids?: string[];
  contradicting_evidence_ids: string[];
  missing_evidence_needed: string[];
  unavailable_evidence_sources?: string[];
  evidence_relevance?: EvidenceRelevanceItem[];
  verdict_rationale?: string;
  strength_vs_winner?: string | null;
  elimination_reason: string | null;
  causal_signals: string[];
}

export interface TimelineEvent {
  event_id: string;
  timestamp: string;
  component: string;
  event_type: string;
  title: string;
  description: string;
  evidence_ids: string[];
  is_origin_candidate: boolean;
  causal_role: string;
}

export interface GraphNode {
  id: string;
  label: string;
  node_type: string;
  status: string;
  metadata: Record<string, unknown>;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  label: string;
  edge_type: string;
  proven: boolean;
  evidence_ids: string[];
  weight: number;
}

export interface GraphPayload {
  nodes: GraphNode[];
  edges: GraphEdge[];
  summary: Record<string, unknown>;
}

export interface ConfidenceBreakdown {
  overall_confidence: number;
  winning_hypothesis_score?: number;
  evidence_quality: number;
  consistency_score: number;
  source_reliability: number;
  coverage_score: number;
  contradiction_penalty: number;
  missing_evidence_penalty: number;
  uncertainty_level: 'low' | 'moderate' | 'high';
  formula_summary?: string;
  score_vs_confidence_note?: string;
  calibration_notes: string[];
}

export interface MetricSummary {
  evidence_id: string;
  name: string;
  service: string;
  unit: string;
  baseline_mean: number;
  baseline_std: number;
  effective_std?: number;
  std_floor?: number;
  low_variance_stabilized?: boolean;
  incident_mean: number;
  incident_max: number;
  z_score: number;
  z_score_capped?: boolean;
  iqr_outlier_ratio: number;
  pct_change: number;
  is_anomalous: boolean;
  timestamps_baseline: string[];
  timestamps_incident: string[];
  baseline_values: number[];
  incident_values: number[];
}

export interface SignalAnalysis {
  is_genuine_incident: boolean;
  anomaly_detected: boolean;
  classification: string;
  domain: string;
  severity: string;
  max_z_score: number;
  max_iqr_outlier_ratio: number;
  pct_change_summary: Record<string, number>;
  metric_summaries: MetricSummary[];
  detection_evidence: string[];
  false_positive_indicators: string[];
  rationale: string;
}

export interface RemediationProposal {
  recommendation: string;
  summary: string;
  proposed_steps: Array<{
    step: number;
    action: string;
    owner: string;
    requires_human_execution: boolean;
  }>;
  expected_impact: string;
  risks: string[];
  validation_steps: string[];
  rollback_plan: string[];
  requires_human_approval: boolean;
  auto_executed: boolean;
  approval_package_id: string;
}

export interface DiagnosisResponse {
  incident_id: string;
  status: string;
  incident_type: string;
  domain: string;
  severity: string;
  is_false_positive: boolean;
  root_cause: string;
  confidence: number;
  confidence_breakdown: ConfidenceBreakdown;
  signal_analysis: SignalAnalysis;
  evidence_ids: string[];
  contradictory_evidence: Array<{
    evidence_id: string;
    source_type: string;
    title: string;
    explanation: string;
  }>;
  missing_evidence: MissingEvidenceItem[];
  timeline: TimelineEvent[];
  hypotheses: Hypothesis[];
  causal_graph: GraphPayload;
  provenance_graph: GraphPayload;
  affected_components: string[];
  remediation: RemediationProposal;
  tool_history: ToolCallRecord[];
  security_summary: {
    strict_read_only?: boolean;
    total_redactions?: number;
    redacted_evidence_ids?: string[];
    prompt_injections_neutralized?: number;
    flagged_evidence_ids?: string[];
    status?: string;
  };
  validation_notes: string[];
  approval_status: string;
  reasoning_mode: string;
  updated_at: string;
}

export interface ApprovalRecord {
  id: number;
  incident_id: string;
  decision: string;
  reviewer: string;
  comments: string;
  recorded_only: boolean;
  created_at: string;
}

export interface AuditLogEntry {
  id: number;
  incident_id: string | null;
  actor: string;
  action: string;
  resource: string;
  mode: string;
  details: Record<string, unknown>;
  timestamp: string;
}

export type AvatarTone = 'blue' | 'mint' | 'lavender' | 'peach' | 'rose';

export interface LocalProfile {
  displayName: string;
  email: string;
  role: string;
  avatarTone: AvatarTone;
  historyPageSize: 10 | 20 | 50;
  compactTables: boolean;
}

export type UserRole = 'admin' | 'reviewer' | 'demo';

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  job_title: string;
  is_active: boolean;
  must_change_password: boolean;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AuthSessionResponse {
  user: AuthUser;
  csrf_token: string;
  expires_at: string;
}

export interface AdminCreateUserPayload {
  name: string;
  email: string;
  role: UserRole;
  job_title: string;
  temporary_password: string;
}

export interface AdminUpdateUserPayload {
  name?: string;
  role?: UserRole;
  job_title?: string;
  is_active?: boolean;
}
