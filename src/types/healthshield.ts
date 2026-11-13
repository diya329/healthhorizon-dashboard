export type SymptomCategory =
  | 'Fever'
  | 'Diarrhoea'
  | 'Vomiting'
  | 'Respiratory'
  | 'Rash / Vector-related'
  | 'Other Cluster';

export type RiskClassification = 'Normal' | 'Watch' | 'Elevated' | 'High priority';

export type AlertStatus =
  | 'New'
  | 'Under Review'
  | 'Investigation Started'
  | 'Verified'
  | 'Dismissed'
  | 'Resolved';

export type EnvironmentalType =
  | 'Waterlogging'
  | 'Water Supply Disruption'
  | 'Drainage Overflow'
  | 'Standing Water'
  | 'Heat Stress';

export type ConfidenceLevel = 'Low' | 'Moderate' | 'High';

export type UserRole = 'viewer' | 'health_officer' | 'administrator';

export interface UserProfile {
  uid: string;
  displayName: string;
  email?: string;
  role: UserRole;
  department: string;
  assignedZone: string;
}

export interface Neighbourhood {
  id: string;
  name: string;
  wardCode: string;
  zone: string;
  city: string;
  lat: number;
  lng: number;
  populationEstimate: number;
  baselineDailyReports: number;
  seasonalStdDev: number;
  opdTrendMultiplier: number; // e.g. 1.0 = normal, 1.45 = +45% OPD load
  facilityAlertsCount: number;
  dataCompleteness: number; // 0-100
  isSimulated: boolean;
}

export interface CommunityReport {
  id: string;
  neighbourhoodId: string;
  neighbourhoodName: string;
  approxLocation: string;
  lat: number;
  lng: number;
  symptomCategory: SymptomCategory;
  peopleAffected: number;
  onsetDate: string; // YYYY-MM-DD
  environmentalObservation: string;
  description: string;
  submittedAt: string; // ISO timestamp
  isSimulated: boolean;
}

export interface EnvironmentalObservation {
  id: string;
  neighbourhoodId: string;
  neighbourhoodName: string;
  type: EnvironmentalType;
  severity: 'Low' | 'Moderate' | 'High';
  rainfallMm24h: number;
  temperatureC: number;
  lat: number;
  lng: number;
  notes: string;
  observedAt: string; // ISO timestamp
  isSimulated: boolean;
}

export interface InvestigationNote {
  id: string;
  author: string;
  timestamp: string;
  note: string;
}

export interface HealthAlert {
  id: string;
  alertCode: string;
  neighbourhoodId: string;
  neighbourhoodName: string;
  alertDate: string;
  riskScore: number;
  classification: RiskClassification;
  status: AlertStatus;
  triggeringSignals: string[];
  assignedOfficer: string;
  investigationNotes: InvestigationNote[];
  outcomeSummary: string;
  isSimulated: boolean;
  updatedAt: string;
}

export interface PreventionAction {
  id: string;
  neighbourhoodId: string;
  neighbourhoodName: string;
  title: string;
  rationale: string;
  priority: 'Routine' | 'Elevated' | 'Urgent';
  status: 'Suggested' | 'Dispatched' | 'Completed';
  isSimulated: boolean;
  createdAt: string;
}

export interface HealthFacility {
  id: string;
  name: string;
  type: 'Medical College Hospital' | 'District Hospital' | 'UPHC / CHC' | 'Referral Hospital';
  lat: number;
  lng: number;
  wardArea: string;
  opdStatus: 'Normal' | 'Elevated Load' | 'Surge Watch';
  notes: string;
}

export interface RiskEngineConfig {
  communityWeight: number; // default 45
  environmentalWeight: number; // default 25
  historicalWeight: number; // default 15
  healthcareWeight: number; // default 15
  watchThreshold: number; // default 30
  elevatedThreshold: number; // default 55
  highPriorityThreshold: number; // default 75
  duplicateCooldownMinutes: number; // default 5
}

export interface NeighbourhoodRiskAssessment {
  neighbourhood: Neighbourhood;
  riskScore: number;
  classification: RiskClassification;
  confidence: ConfidenceLevel;
  dataCompleteness: number;
  subScores: {
    community: number;
    environmental: number;
    historical: number;
    healthcare: number;
  };
  metrics: {
    reports24h: number;
    reports72h: number;
    reports7d: number;
    totalReports: number;
    peopleAffected7d: number;
    currentDailyRate: number;
    baselineDeltaPct: number;
    activeDaysLast5: number;
    topSymptoms: { category: SymptomCategory; count: number; people: number }[];
    envHazardsCount7d: number;
    waterloggingCount7d: number;
    waterDisruptionCount7d: number;
    latestReportAt: string | null;
  };
  contributingSignals: string[];
  explanation: string;
  assessmentSource?: 'ml-model' | 'rule-baseline';
  mlPrediction?: MlPredictionResult;
}

export interface WeatherSnapshot {
  source: 'open-meteo-live' | 'simulated-fallback';
  fetchedAt: string;
  locationLabel: string;
  current: {
    temperatureC: number;
    humidityPct: number;
    precipitationMm: number;
    rainMm: number;
    conditionLabel: string;
  };
  daily: {
    date: string;
    tempMaxC: number;
    tempMinC: number;
    precipitationMm: number;
  }[];
  error?: string;
}

export type AqiScale = 'us_aqi' | 'european_aqi';

export type AqiCategoryLabel =
  | 'Good'
  | 'Moderate'
  | 'Elevated'
  | 'Poor'
  | 'Very poor'
  | 'Severe';

export interface LocationEnvTelemetry {
  key: string;
  lat: number;
  lng: number;
  locationName: string;
  source: 'open-meteo-modelled' | 'unavailable';
  isModelled: boolean;
  fetchedAt: string;
  observedTime: string;
  temperatureC: number | null;
  precipitationMm: number | null;
  humidityPct: number | null;
  usAqi: number | null;
  europeanAqi: number | null;
  pm25: number | null;
  pm10: number | null;
  no2: number | null;
  o3: number | null;
  so2: number | null;
  co: number | null;
  error?: string;
}

export interface EmailNotificationLog {
  id: string;
  alertId: string;
  alertCode: string;
  neighbourhoodId: string;
  neighbourhoodName: string;
  riskScore: number;
  recipientOfficer: string;
  recipientEmail: string;
  subject: string;
  bodyPreview: string;
  triggerReason: 'Score Exceeded 75' | 'Manual Resend';
  status: 'Simulated Dispatch';
  sentAt: string;
}

export interface MlFeaturePayload {
  neighbourhood_id: string;
  temperature: number;
  rainfall: number;
  humidity: number;
  water_supply_interruptions: number;
  mosquito_activity_index: number;
  fever_cases: number;
  diarrhoea_cases: number;
  vomiting_cases: number;
  population_density: number;
  historical_avg_fever_cases: number;
  historical_avg_fever?: number;
}

export interface MlContributingFactor {
  feature: string;
  label: string;
  value: number;
  importance_pct: number;
  direction: 'elevated' | 'below_baseline' | 'nominal' | string;
}

export interface MlPredictionResult {
  neighbourhood_id: string;
  predicted_risk_category: string;
  normalized_classification: RiskClassification;
  predicted_risk_score: number;
  investigation_priority: string;
  recommended_preventive_action: string;
  prediction_source?: string;
  data_type?: string;
  class_probabilities: Record<string, number>;
  contributing_factors: MlContributingFactor[];
  model_metadata: {
    classifier_model: string;
    regressor_model: string;
    scaler_model: string;
    predicted_at: string;
    note?: string;
  };
  inputs_used?: MlFeaturePayload;
}

export type MlBackendStatus = 'unconfigured' | 'connecting' | 'connected' | 'unavailable';

export interface MlHealthResponse {
  status: string;
  models_loaded: boolean;
  artifact_reporting?: 'explicit' | 'models_loaded_flag';
  artifacts: Record<string, boolean>;
  classifier_type: string | null;
  regressor_type: string | null;
  expected_features: string[];
  classes: string[];
  sample_rows_available: number;
  errors: string[];
  loaded_at: string | null;
}

export interface ColabSampleRow extends MlFeaturePayload {
  row_index: number;
  is_synthetic_colab_demo: true;
  ground_truth_category?: string;
  ground_truth_score?: number | null;
}

export type AiMessageKind =
  | 'verified-ml-prediction'
  | 'ml-comparison'
  | 'input-required'
  | 'general-info'
  | 'error';

export interface AiPredictionCardData {
  neighbourhoodName: string;
  isSimulatedData: boolean;
  payload: MlFeaturePayload;
  result: MlPredictionResult;
  endpointUsed: string;
}

export interface AiMissingInputsPrompt {
  promptId: string;
  reason: string;
  partialValues: Partial<MlFeaturePayload>;
  missingFields: string[];
  resolved?: boolean;
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  timestamp: string;
  text: string;
  kind: AiMessageKind;
  predictions?: AiPredictionCardData[];
  missingInputsPrompt?: AiMissingInputsPrompt;
  geminiStatus?: {
    used: boolean;
    model?: string;
    error?: string;
  };
}

