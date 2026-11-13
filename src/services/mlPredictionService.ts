import {
  ColabSampleRow,
  CommunityReport,
  EnvironmentalObservation,
  MlFeaturePayload,
  MlHealthResponse,
  MlPredictionResult,
  Neighbourhood,
  RiskClassification,
  WeatherSnapshot,
} from '../types/healthshield';

export const ML_API_URL_STORAGE_KEY = 'healthhorizon_ml_api_url_v1';
export const DEFAULT_ML_API_URL = 'https://healthhorizon-ml-api.onrender.com';

export function normalizeApiBaseUrl(url: string): string {
  let cleaned = url.trim().replace(/\/+$/, '');
  if (!cleaned) return '';
  // Guard against duplicated or pasted endpoint paths (/health, /predict, /docs, /api/health, /api/predict, /api)
  const suffixPattern = /\/(?:api\/health|api\/predict|predict\/batch|health|predict|docs|redoc|openapi\.json|api)$/i;
  while (suffixPattern.test(cleaned)) {
    cleaned = cleaned.replace(suffixPattern, '').replace(/\/+$/, '');
  }
  return cleaned;
}

export function getInitialMlApiUrl(): string {
  try {
    const stored = localStorage.getItem(ML_API_URL_STORAGE_KEY);
    if (stored !== null) return normalizeApiBaseUrl(stored);
  } catch {
    // ignore storage access issues
  }
  const envUrl = import.meta.env.VITE_ML_API_URL;
  if (typeof envUrl === 'string' && envUrl.trim()) {
    return normalizeApiBaseUrl(envUrl);
  }
  return DEFAULT_ML_API_URL;
}

export function normalizeRiskClassification(raw: string): RiskClassification {
  const low = raw.trim().toLowerCase();
  if (low.includes('high') || low.includes('critical') || low.includes('severe')) {
    return 'High priority';
  }
  if (low.includes('elevated') || low.includes('medium') || low.includes('moderate')) {
    return 'Elevated';
  }
  if (low.includes('watch')) {
    return 'Watch';
  }
  return 'Normal';
}

export function extractWardMlFeatures(
  nb: Neighbourhood,
  reports: CommunityReport[],
  environmental: EnvironmentalObservation[],
  weather: WeatherSnapshot | null,
  colabOverride?: ColabSampleRow | null
): MlFeaturePayload {
  if (colabOverride) {
    return {
      neighbourhood_id: nb.id,
      temperature: Number(colabOverride.temperature),
      rainfall: Number(colabOverride.rainfall),
      humidity: Number(colabOverride.humidity),
      water_supply_interruptions: Number(colabOverride.water_supply_interruptions),
      mosquito_activity_index: Number(colabOverride.mosquito_activity_index),
      fever_cases: Number(colabOverride.fever_cases),
      diarrhoea_cases: Number(colabOverride.diarrhoea_cases),
      vomiting_cases: Number(colabOverride.vomiting_cases),
      population_density: Number(colabOverride.population_density),
      historical_avg_fever_cases: Number(colabOverride.historical_avg_fever_cases),
    };
  }

  const nowMs = Date.now();
  const ms7d = 7 * 24 * 3600 * 1000;
  const nbReports7d = reports.filter(
    (r) => r.neighbourhoodId === nb.id && nowMs - new Date(r.submittedAt).getTime() <= ms7d
  );
  const nbEnv7d = environmental.filter(
    (e) => rWithin7d(e.observedAt, nowMs, ms7d) && e.neighbourhoodId === nb.id
  );

  let feverCases = 0;
  let diarrhoeaCases = 0;
  let vomitingCases = 0;

  for (const r of nbReports7d) {
    if (r.symptomCategory === 'Fever' || r.symptomCategory === 'Rash / Vector-related') {
      feverCases += r.peopleAffected;
    } else if (r.symptomCategory === 'Diarrhoea') {
      diarrhoeaCases += r.peopleAffected;
    } else if (r.symptomCategory === 'Vomiting') {
      vomitingCases += r.peopleAffected;
    }
  }

  const waterInterruptions =
    nbEnv7d.filter(
      (e) => e.type === 'Water Supply Disruption' || e.type === 'Drainage Overflow'
    ).length +
    nbReports7d.filter(
      (r) =>
        r.environmentalObservation === 'Water Supply Disruption' ||
        r.environmentalObservation === 'Drainage Overflow'
    ).length;

  const waterloggingSignals =
    nbEnv7d.filter((e) => e.type === 'Waterlogging' || e.type === 'Standing Water').length +
    nbReports7d.filter(
      (r) =>
        r.environmentalObservation === 'Waterlogging' ||
        r.environmentalObservation === 'Standing Water'
    ).length;

  const temperature = Number(
    (weather?.current.temperatureC ?? nbEnv7d[0]?.temperatureC ?? 28.5).toFixed(1)
  );
  const rainfall = Number(
    Math.max(weather?.current.precipitationMm ?? 0, ...nbEnv7d.map((e) => e.rainfallMm24h)).toFixed(
      1
    )
  );
  const humidity = Number((weather?.current.humidityPct ?? 65).toFixed(1));

  // Derive 0-10 mosquito activity index from stagnant water/waterlogging, rainfall, humidity & vector reports
  const vectorReports = nbReports7d.filter(
    (r) => r.symptomCategory === 'Rash / Vector-related'
  ).length;
  const mosquitoIndex = Number(
    Math.min(
      10,
      1.2 +
        waterloggingSignals * 1.45 +
        (rainfall >= 20 ? 1.8 : rainfall >= 5 ? 0.9 : 0) +
        (humidity >= 70 ? 1.1 : 0.3) +
        vectorReports * 1.5
    ).toFixed(2)
  );

  // Approximate ward area density (people per sq km based on ~2.5-3.2 sq km Indore urban ward footprint)
  const populationDensity = Math.round(nb.populationEstimate / 2.8);
  const historicalAvgFeverCases = Number((nb.baselineDailyReports * 7 * 0.45).toFixed(2));

  return {
    neighbourhood_id: nb.id,
    temperature,
    rainfall,
    humidity,
    water_supply_interruptions: waterInterruptions,
    mosquito_activity_index: mosquitoIndex,
    fever_cases: feverCases,
    diarrhoea_cases: diarrhoeaCases,
    vomiting_cases: vomitingCases,
    population_density: populationDensity,
    historical_avg_fever_cases: historicalAvgFeverCases,
  };
}

function rWithin7d(iso: string, nowMs: number, ms7d: number): boolean {
  return nowMs - new Date(iso).getTime() <= ms7d;
}

export type MlErrorKind = 'http' | 'network' | 'timeout' | 'parse';

export class MlApiError extends Error {
  status?: number;
  endpoint: string;
  method: string;
  errorKind: MlErrorKind;

  constructor(
    message: string,
    endpoint: string,
    method: string,
    errorKind: MlErrorKind,
    status?: number
  ) {
    super(message);
    this.name = 'MlApiError';
    this.endpoint = endpoint;
    this.method = method;
    this.errorKind = errorKind;
    this.status = status;
  }
}

async function fetchJsonWithTimeout<T>(url: string, init?: RequestInit, timeoutMs = 25000): Promise<T> {
  const method = (init?.method || 'GET').toUpperCase();
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
    });
    const rawText = await res.text();

    if (!res.ok) {
      let detail = res.statusText || 'Request failed';
      if (rawText) {
        try {
          const parsedErr = JSON.parse(rawText);
          if (parsedErr?.detail) {
            detail =
              typeof parsedErr.detail === 'string'
                ? parsedErr.detail
                : JSON.stringify(parsedErr.detail);
          } else if (parsedErr?.message) {
            detail = String(parsedErr.message);
          } else {
            detail = rawText.slice(0, 240);
          }
        } catch {
          detail = rawText.slice(0, 240);
        }
      }
      console.error(`[HealthHorizon ML] ${method} ${url} -> HTTP ${res.status}`, rawText);
      throw new MlApiError(
        `HTTP ${res.status}${res.statusText ? ` (${res.statusText})` : ''} on ${method} ${url}: ${detail}`,
        url,
        method,
        'http',
        res.status
      );
    }

    try {
      const parsed = JSON.parse(rawText) as T;
      console.info(`[HealthHorizon ML] ${method} ${url} -> HTTP ${res.status}`, parsed);
      return parsed;
    } catch {
      console.error(
        `[HealthHorizon ML] ${method} ${url} -> HTTP ${res.status} (Invalid JSON)`,
        rawText.slice(0, 240)
      );
      throw new MlApiError(
        `Invalid JSON response (HTTP ${res.status}) on ${method} ${url}.`,
        url,
        method,
        'parse',
        res.status
      );
    }
  } catch (err) {
    if (err instanceof MlApiError) throw err;
    if (err instanceof DOMException && err.name === 'AbortError') {
      const msg = `Timeout after ${Math.round(timeoutMs / 1000)}s on ${method} ${url}`;
      console.error(`[HealthHorizon ML] ${msg}`);
      throw new MlApiError(msg, url, method, 'timeout');
    }
    const reason = err instanceof Error ? err.message : 'Network error';
    const msg = `Network/CORS error on ${method} ${url}: ${reason}`;
    console.error(`[HealthHorizon ML] ${msg}`, err);
    throw new MlApiError(msg, url, method, 'network');
  } finally {
    window.clearTimeout(timer);
  }
}

function isArtifactPresent(val: unknown): boolean {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return val > 0;
  if (typeof val === 'string') {
    const low = val.trim().toLowerCase();
    return low.length > 0 && !['false', 'missing', 'none', 'null', 'unavailable', 'error', '0'].includes(low);
  }
  if (val && typeof val === 'object') return true;
  return false;
}

function normalizeHealthResponse(raw: unknown, endpoint: string): MlHealthResponse {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new MlApiError(
      `Invalid JSON health payload on GET ${endpoint}.`,
      endpoint,
      'GET',
      'parse'
    );
  }
  const obj = raw as Record<string, unknown>;
  const rawArtifacts =
    obj.artifacts && typeof obj.artifacts === 'object' && !Array.isArray(obj.artifacts)
      ? (obj.artifacts as Record<string, unknown>)
      : null;

  const hasDirectArtifactFields =
    'classifier' in obj ||
    'regressor' in obj ||
    'scaler' in obj ||
    'label_encoder' in obj ||
    'classifier_loaded' in obj ||
    'regressor_loaded' in obj ||
    'scaler_loaded' in obj ||
    'label_encoder_loaded' in obj;

  const explicitLoadedFlag = typeof obj.models_loaded === 'boolean' ? obj.models_loaded : null;

  let classifierOk = false;
  let regressorOk = false;
  let scalerOk = false;
  let encoderOk = false;
  let artifactReporting: 'explicit' | 'models_loaded_flag' = 'explicit';

  if (rawArtifacts && Object.keys(rawArtifacts).length > 0) {
    // Format 1: Nested artifacts object { artifacts: { classifier, regressor, scaler, label_encoder } }
    classifierOk = isArtifactPresent(rawArtifacts.classifier);
    regressorOk = isArtifactPresent(rawArtifacts.regressor);
    scalerOk = isArtifactPresent(rawArtifacts.scaler);
    encoderOk = isArtifactPresent(rawArtifacts.label_encoder);
  } else if (hasDirectArtifactFields) {
    // Format 2: Direct artifact fields { classifier, regressor, scaler, label_encoder } or *_loaded
    classifierOk = isArtifactPresent(obj.classifier ?? obj.classifier_loaded);
    regressorOk = isArtifactPresent(obj.regressor ?? obj.regressor_loaded);
    scalerOk = isArtifactPresent(obj.scaler ?? obj.scaler_loaded);
    encoderOk = isArtifactPresent(obj.label_encoder ?? obj.label_encoder_loaded);
  } else {
    // Format 3: Boolean models_loaded flag e.g. { "status": "healthy", "models_loaded": true }
    artifactReporting = 'models_loaded_flag';
    const loaded = explicitLoadedFlag === true;
    classifierOk = loaded;
    regressorOk = loaded;
    scalerOk = loaded;
    encoderOk = loaded;
  }

  const modelsLoaded =
    explicitLoadedFlag !== null
      ? explicitLoadedFlag
      : classifierOk && regressorOk && scalerOk && encoderOk;

  return {
    status: typeof obj.status === 'string' ? obj.status : modelsLoaded ? 'healthy' : 'unavailable',
    models_loaded: modelsLoaded,
    artifact_reporting: artifactReporting,
    artifacts: {
      classifier: classifierOk,
      regressor: regressorOk,
      scaler: scalerOk,
      label_encoder: encoderOk,
    },
    classifier_type:
      typeof obj.classifier_type === 'string' ? obj.classifier_type : 'XGBClassifier',
    regressor_type:
      typeof obj.regressor_type === 'string' ? obj.regressor_type : 'RandomForestRegressor',
    expected_features: Array.isArray(obj.expected_features)
      ? obj.expected_features.map((f) => String(f))
      : [
          'temperature',
          'rainfall',
          'humidity',
          'water_supply_interruptions',
          'mosquito_activity_index',
          'fever_cases',
          'diarrhoea_cases',
          'vomiting_cases',
          'population_density',
          'historical_avg_fever',
        ],
    classes: Array.isArray(obj.classes) ? obj.classes.map((c) => String(c)) : [],
    sample_rows_available:
      typeof obj.sample_rows_available === 'number' ? obj.sample_rows_available : 0,
    errors: Array.isArray(obj.errors) ? obj.errors.map((e) => String(e)) : [],
    loaded_at: typeof obj.loaded_at === 'string' ? obj.loaded_at : null,
  };
}

function toApiPredictPayload(payload: MlFeaturePayload): Record<string, string | number> {
  const histAvgFever = Number(payload.historical_avg_fever ?? payload.historical_avg_fever_cases);
  return {
    neighbourhood_id: String(payload.neighbourhood_id || 'NH_NEW'),
    temperature: Number(payload.temperature),
    rainfall: Number(payload.rainfall),
    humidity: Number(payload.humidity),
    water_supply_interruptions: Math.max(0, Math.round(Number(payload.water_supply_interruptions))),
    mosquito_activity_index: Number(payload.mosquito_activity_index),
    fever_cases: Math.max(0, Math.round(Number(payload.fever_cases))),
    diarrhoea_cases: Math.max(0, Math.round(Number(payload.diarrhoea_cases))),
    vomiting_cases: Math.max(0, Math.round(Number(payload.vomiting_cases))),
    population_density: Number(payload.population_density),
    // Send historical_avg_fever (deployed FastAPI NeighbourhoodData schema) and alias for local backend compatibility
    historical_avg_fever: histAvgFever,
    historical_avg_fever_cases: histAvgFever,
  };
}

function normalizePredictionResult(
  raw: unknown,
  endpoint: string,
  payload?: MlFeaturePayload
): MlPredictionResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new MlApiError(
      `POST ${endpoint} returned an invalid JSON prediction payload.`,
      endpoint,
      'POST',
      'parse'
    );
  }
  const obj = raw as Record<string, unknown>;
  const scoreRaw = obj.risk_score ?? obj.predicted_risk_score ?? obj.score;
  const rawScore = scoreRaw === undefined || scoreRaw === null ? NaN : Number(scoreRaw);
  const rawCategory = obj.predicted_risk_category ?? obj.risk_category ?? obj.category;

  if (!Number.isFinite(rawScore) || typeof rawCategory !== 'string' || !rawCategory.trim()) {
    throw new MlApiError(
      `POST ${endpoint} response missing risk_score / predicted_risk_score or predicted_risk_category.`,
      endpoint,
      'POST',
      'parse'
    );
  }

  const rawMeta =
    obj.model_metadata && typeof obj.model_metadata === 'object' && !Array.isArray(obj.model_metadata)
      ? (obj.model_metadata as Record<string, unknown>)
      : {};

  const rawProbs =
    obj.class_probabilities &&
    typeof obj.class_probabilities === 'object' &&
    !Array.isArray(obj.class_probabilities)
      ? (obj.class_probabilities as Record<string, unknown>)
      : {};
  const classProbabilities: Record<string, number> = {};
  for (const [k, v] of Object.entries(rawProbs)) {
    const n = Number(v);
    if (Number.isFinite(n)) classProbabilities[k] = n;
  }

  const rawAction =
    obj.recommended_action ?? obj.recommended_preventive_action ?? obj.action;
  const rawPriority = obj.investigation_priority ?? obj.priority;

  return {
    neighbourhood_id:
      typeof obj.neighbourhood_id === 'string' && obj.neighbourhood_id
        ? obj.neighbourhood_id
        : payload?.neighbourhood_id ?? 'unknown',
    predicted_risk_category: rawCategory,
    normalized_classification: normalizeRiskClassification(
      typeof obj.normalized_classification === 'string' && obj.normalized_classification
        ? obj.normalized_classification
        : rawCategory
    ),
    predicted_risk_score: Math.min(100, Math.max(0, rawScore)),
    investigation_priority:
      typeof rawPriority === 'string' && rawPriority.trim()
        ? rawPriority
        : 'Priority Review Recommended',
    recommended_preventive_action:
      typeof rawAction === 'string' && rawAction.trim()
        ? rawAction
        : 'Conduct targeted neighbourhood verification and environmental inspection.',
    prediction_source:
      typeof obj.prediction_source === 'string' ? obj.prediction_source : undefined,
    data_type: typeof obj.data_type === 'string' ? obj.data_type : undefined,
    class_probabilities: classProbabilities,
    contributing_factors: Array.isArray(obj.contributing_factors) ? obj.contributing_factors : [],
    model_metadata: {
      classifier_model:
        typeof rawMeta.classifier_model === 'string' ? rawMeta.classifier_model : 'XGBClassifier',
      regressor_model:
        typeof rawMeta.regressor_model === 'string'
          ? rawMeta.regressor_model
          : 'RandomForestRegressor',
      scaler_model:
        typeof rawMeta.scaler_model === 'string' ? rawMeta.scaler_model : 'StandardScaler',
      predicted_at:
        typeof rawMeta.predicted_at === 'string'
          ? rawMeta.predicted_at
          : new Date().toISOString(),
      note: typeof rawMeta.note === 'string' ? rawMeta.note : undefined,
    },
    inputs_used: payload,
  };
}

export async function checkMlBackendHealth(apiBaseUrl: string): Promise<MlHealthResponse> {
  const base = normalizeApiBaseUrl(apiBaseUrl);
  if (!base) {
    throw new Error('FastAPI ML backend URL is not configured.');
  }
  const endpoint = `${base}/health`;
  const raw = await fetchJsonWithTimeout<unknown>(endpoint, { method: 'GET' }, 25000);
  return normalizeHealthResponse(raw, endpoint);
}

export async function predictSingleNeighbourhood(
  apiBaseUrl: string,
  payload: MlFeaturePayload
): Promise<MlPredictionResult> {
  const base = normalizeApiBaseUrl(apiBaseUrl);
  if (!base) {
    throw new Error('FastAPI ML backend URL is not configured.');
  }
  const endpoint = `${base}/predict`;
  const raw = await fetchJsonWithTimeout<unknown>(
    endpoint,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(toApiPredictPayload(payload)),
    },
    20000
  );
  return normalizePredictionResult(raw, endpoint, payload);
}

export async function predictBatchNeighbourhoods(
  apiBaseUrl: string,
  items: MlFeaturePayload[]
): Promise<MlPredictionResult[]> {
  const base = normalizeApiBaseUrl(apiBaseUrl);
  if (!base) {
    throw new Error('FastAPI ML backend URL is not configured.');
  }

  // Call verified POST /predict endpoint in bounded concurrent chunks (avoids 404 on backends without /predict/batch)
  const results: MlPredictionResult[] = new Array(items.length);
  const chunkSize = 5;
  for (let start = 0; start < items.length; start += chunkSize) {
    const slice = items.slice(start, start + chunkSize);
    const chunkResults = await Promise.all(
      slice.map((item) => predictSingleNeighbourhood(base, item))
    );
    chunkResults.forEach((pred, offset) => {
      results[start + offset] = pred;
    });
  }
  return results;
}

export async function fetchColabSampleData(apiBaseUrl: string, limit = 25): Promise<ColabSampleRow[]> {
  const base = normalizeApiBaseUrl(apiBaseUrl);
  if (!base) {
    throw new Error('FastAPI ML backend URL is not configured.');
  }
  const endpoint = `${base}/sample-data?limit=${limit}`;
  const res = await fetchJsonWithTimeout<{ rows: ColabSampleRow[] }>(
    endpoint,
    { method: 'GET' },
    12000
  );
  return Array.isArray(res?.rows) ? res.rows : [];
}

function cleanColName(col: string): string {
  return col
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function parseColabCsvText(csvText: string): ColabSampleRow[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 2) {
    throw new Error('CSV must include a header row and at least one synthetic data row.');
  }

  const headers = lines[0].split(',').map((h) => cleanColName(h.replace(/^"|"$/g, '')));
  const rows: ColabSampleRow[] = [];

  for (let i = 1; i < lines.length && rows.length < 100; i++) {
    const cells = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    const rec: Record<string, string> = {};
    headers.forEach((h, idx) => {
      rec[h] = cells[idx] ?? '';
    });

    const num = (keys: string[], fallback = 0): number => {
      for (const k of keys) {
        if (rec[k] !== undefined && rec[k] !== '') {
          const parsed = Number(rec[k]);
          if (!Number.isNaN(parsed)) return parsed;
        }
      }
      return fallback;
    };

    const str = (keys: string[], fallback = ''): string => {
      for (const k of keys) {
        if (rec[k] !== undefined && rec[k] !== '') return rec[k];
      }
      return fallback;
    };

    rows.push({
      row_index: i - 1,
      is_synthetic_colab_demo: true,
      neighbourhood_id: str(
        ['neighbourhood_id', 'neighborhood_id', 'ward_id', 'id'],
        `colab_ward_${i}`
      ),
      temperature: num(['temperature', 'temp', 'temperature_c'], 28.5),
      rainfall: num(['rainfall', 'rainfall_mm', 'precipitation'], 10),
      humidity: num(['humidity', 'relative_humidity', 'humidity_pct'], 68),
      water_supply_interruptions: num(
        ['water_supply_interruptions', 'water_supply_interruption', 'water_disruptions'],
        0
      ),
      mosquito_activity_index: num(['mosquito_activity_index', 'mosquito_index', 'vector_index'], 3),
      fever_cases: num(['fever_cases', 'fever_count', 'fever'], 2),
      diarrhoea_cases: num(['diarrhoea_cases', 'diarrhea_cases', 'diarrhoea'], 1),
      vomiting_cases: num(['vomiting_cases', 'vomiting_count', 'vomiting'], 0),
      population_density: num(['population_density', 'pop_density', 'density'], 18000),
      historical_avg_fever_cases: num(
        [
          'historical_avg_fever',
          'historical_avg_fever_cases',
          'historical_average_fever_cases',
          'hist_avg_fever_cases',
        ],
        2.5
      ),
      ground_truth_category: str(['risk_category', 'risk_label', 'label', 'target_category']) || undefined,
      ground_truth_score: rec.risk_score || rec.score ? num(['risk_score', 'score'], 0) : undefined,
    });
  }

  return rows;
}
