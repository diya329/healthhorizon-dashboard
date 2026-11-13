import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import {
  AlertStatus,
  ColabSampleRow,
  CommunityReport,
  EmailNotificationLog,
  EnvironmentalObservation,
  EnvironmentalType,
  HealthAlert,
  MlBackendStatus,
  MlFeaturePayload,
  MlHealthResponse,
  MlPredictionResult,
  Neighbourhood,
  NeighbourhoodRiskAssessment,
  PreventionAction,
  RiskEngineConfig,
  SymptomCategory,
  UserProfile,
  WeatherSnapshot,
} from '../types/healthshield';
import {
  buildIndoreSeedData,
  DEFAULT_RISK_CONFIG,
  OFFICER_EMAIL_DIRECTORY,
} from '../data/indoreSeed';
import { assessNeighbourhoodRisk } from '../engine/riskEngine';
import { mergePreventionActions } from '../engine/preventionEngine';
import { fetchIndoreLiveWeather } from '../services/weatherService';
import {
  checkMlBackendHealth,
  extractWardMlFeatures,
  fetchColabSampleData,
  getInitialMlApiUrl,
  ML_API_URL_STORAGE_KEY,
  normalizeApiBaseUrl,
  parseColabCsvText,
  predictBatchNeighbourhoods,
  predictSingleNeighbourhood,
} from '../services/mlPredictionService';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testFirestoreConnection,
} from '../services/firebase';

const STORAGE_KEY = 'healthshield_indore_state_v1';
const EMAIL_STORAGE_KEY = 'healthshield_email_dispatches_v1';

interface StoredState {
  neighbourhoods: Neighbourhood[];
  reports: CommunityReport[];
  environmental: EnvironmentalObservation[];
  alerts: HealthAlert[];
  preventionActions: PreventionAction[];
  config: RiskEngineConfig;
}

export interface ReportSubmissionInput {
  neighbourhoodId: string;
  approxLocation: string;
  symptomCategory: SymptomCategory;
  peopleAffected: number;
  onsetDate: string;
  environmentalObservation: string;
  description: string;
}

export interface EnvObservationInput {
  neighbourhoodId: string;
  type: EnvironmentalType;
  severity: 'Low' | 'Moderate' | 'High';
  rainfallMm24h: number;
  temperatureC: number;
  notes: string;
}

interface HealthShieldContextValue {
  // Auth & Backend mode
  authReady: boolean;
  currentUser: User | null;
  userProfile: UserProfile | null;
  backendMode: 'firestore' | 'local-demo';
  firestoreStatus: string;
  authError: string | null;
  isSyncing: boolean;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;

  // Core Surveillance State
  neighbourhoods: Neighbourhood[];
  reports: CommunityReport[];
  environmental: EnvironmentalObservation[];
  alerts: HealthAlert[];
  preventionActions: PreventionAction[];
  config: RiskEngineConfig;
  assessments: NeighbourhoodRiskAssessment[];
  weather: WeatherSnapshot | null;
  weatherLoading: boolean;
  refreshWeather: () => Promise<void>;

  // Selected state
  selectedNeighbourhoodId: string | null;
  setSelectedNeighbourhoodId: (id: string | null) => void;

  // Actions
  submitCommunityReport: (
    input: ReportSubmissionInput
  ) => Promise<{ ok: boolean; message: string; report?: CommunityReport; newScore?: number }>;
  addEnvironmentalObservation: (
    input: EnvObservationInput
  ) => Promise<{ ok: boolean; message: string }>;
  updateAlertWorkflow: (
    alertId: string,
    updates: {
      status?: AlertStatus;
      assignedOfficer?: string;
      newNote?: string;
      outcomeSummary?: string;
    }
  ) => Promise<{ ok: boolean; message: string }>;
  updatePreventionActionStatus: (
    actionId: string,
    status: PreventionAction['status']
  ) => Promise<void>;
  updateRiskConfig: (next: RiskEngineConfig) => void;
  simulateClusterSpike: (neighbourhoodId: string, symptomCategory: SymptomCategory) => Promise<string>;
  resetSimulatedDataset: () => Promise<void>;

  // Mock Email Notifications (Score > 75)
  emailNotifications: EmailNotificationLog[];
  dispatchAlertEmailNotification: (
    alertId: string,
    recipientOfficerOverride?: string
  ) => Promise<{ ok: boolean; message: string; log?: EmailNotificationLog }>;

  // Python FastAPI ML Backend & Colab Synthetic Demo Mode
  mlApiUrl: string;
  mlStatus: MlBackendStatus;
  mlError: string | null;
  mlHealth: MlHealthResponse | null;
  mlPredictions: Record<string, MlPredictionResult>;
  lastMlSyncAt: string | null;
  colabSampleRows: ColabSampleRow[];
  colabDemoActive: boolean;
  setAndTestMlApiUrl: (url: string) => Promise<{ ok: boolean; message: string }>;
  refreshMlPredictions: () => Promise<{ ok: boolean; message: string }>;
  runSingleMlPrediction: (
    payload: MlFeaturePayload
  ) => Promise<{ ok: boolean; message: string; result?: MlPredictionResult }>;
  loadColabSampleFromBackend: () => Promise<{ ok: boolean; message: string }>;
  importColabSampleCsv: (csvText: string) => Promise<{ ok: boolean; message: string }>;
  clearColabDemo: () => void;

  // HEALTHSHIELD AI Conversational Assistant
  aiDrawerOpen: boolean;
  setAiDrawerOpen: (open: boolean) => void;
  pendingAiPrompt: { id: number; prompt: string } | null;
  consumePendingAiPrompt: () => void;
  askAiAboutWard: (neighbourhoodId: string, prompt?: string) => void;
  recordAiMlPredictions: (map: Record<string, MlPredictionResult>) => void;
}

const HealthShieldContext = createContext<HealthShieldContextValue | null>(null);

function loadLocalState(): StoredState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredState>;
      if (
        Array.isArray(parsed.neighbourhoods) &&
        parsed.neighbourhoods.length > 0 &&
        Array.isArray(parsed.reports)
      ) {
        return {
          neighbourhoods: parsed.neighbourhoods,
          reports: parsed.reports,
          environmental: parsed.environmental ?? [],
          alerts: parsed.alerts ?? [],
          preventionActions: parsed.preventionActions ?? [],
          config: { ...DEFAULT_RISK_CONFIG, ...(parsed.config ?? {}) },
        };
      }
    }
  } catch {
    // fallback to clean seed
  }
  const seed = buildIndoreSeedData();
  return {
    ...seed,
    config: DEFAULT_RISK_CONFIG,
  };
}

function saveLocalState(state: StoredState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

function loadInitialEmailDispatches(): EmailNotificationLog[] {
  try {
    const raw = localStorage.getItem(EMAIL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // fallback
  }
  const officer = 'Dr. Ananya Verma (IDSP Epidemiologist)';
  return [
    {
      id: 'eml_sim_khajrana_init',
      alertId: 'alt_sim_khajrana',
      alertCode: 'ALT-IND-2026-014',
      neighbourhoodId: 'nb_khajrana',
      neighbourhoodName: 'Khajrana',
      riskScore: 84,
      recipientOfficer: officer,
      recipientEmail: OFFICER_EMAIL_DIRECTORY[officer] ?? 'rrt.duty.desk@indorehealth.demo',
      subject: '[HEALTH HORIZON PRIORITY] Anomaly Score 84/100 in Khajrana (ALT-IND-2026-014)',
      bodyPreview:
        'Potential anomaly requiring field verification in Khajrana. Score exceeded 75/100 threshold: Diarrhoea & vomiting reports +260% above baseline alongside water supply disruption logs.',
      triggerReason: 'Score Exceeded 75',
      status: 'Simulated Dispatch',
      sentAt: new Date(Date.now() - 7.5 * 3600 * 1000).toISOString(),
    },
  ];
}

function containsPiiPattern(text: string): boolean {
  const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;
  const phoneRegex = /(?:\+91[\s-]?)?[6-9]\d{9}/;
  return emailRegex.test(text) || phoneRegex.test(text);
}

function makeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '_');
}

export const HealthShieldProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initial = useMemo(() => loadLocalState(), []);

  const [neighbourhoods, setNeighbourhoods] = useState<Neighbourhood[]>(initial.neighbourhoods);
  const [reports, setReports] = useState<CommunityReport[]>(initial.reports);
  const [environmental, setEnvironmental] = useState<EnvironmentalObservation[]>(
    initial.environmental
  );
  const [alerts, setAlerts] = useState<HealthAlert[]>(initial.alerts);
  const [preventionActions, setPreventionActions] = useState<PreventionAction[]>(
    initial.preventionActions
  );
  const [config, setConfig] = useState<RiskEngineConfig>(initial.config);

  const [weather, setWeather] = useState<WeatherSnapshot | null>(null);
  const [weatherLoading, setWeatherLoading] = useState<boolean>(true);

  const [authReady, setAuthReady] = useState<boolean>(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [firestoreStatus, setFirestoreStatus] = useState<string>(
    'Demo mode (browser persistence) — sign in to sync with Cloud Firestore'
  );
  const [authError, setAuthError] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [selectedNeighbourhoodId, setSelectedNeighbourhoodId] = useState<string | null>(null);
  const [emailNotifications, setEmailNotifications] = useState<EmailNotificationLog[]>(() =>
    loadInitialEmailDispatches()
  );

  // FastAPI ML Backend & Colab Synthetic Dataset State
  const [mlApiUrl, setMlApiUrl] = useState<string>(() => getInitialMlApiUrl());
  const [mlStatus, setMlStatus] = useState<MlBackendStatus>(() =>
    getInitialMlApiUrl() ? 'connecting' : 'unconfigured'
  );
  const [mlError, setMlError] = useState<string | null>(() =>
    getInitialMlApiUrl()
      ? null
      : 'FastAPI ML backend URL is not configured. Configure VITE_ML_API_URL or connect your deployed Python backend in Settings.'
  );
  const [mlHealth, setMlHealth] = useState<MlHealthResponse | null>(null);
  const [mlPredictions, setMlPredictions] = useState<Record<string, MlPredictionResult>>({});
  const [lastMlSyncAt, setLastMlSyncAt] = useState<string | null>(null);
  const [colabSampleRows, setColabSampleRows] = useState<ColabSampleRow[]>([]);
  const [colabDemoActive, setColabDemoActive] = useState<boolean>(false);

  // HEALTHSHIELD AI Conversational Assistant State
  const [aiDrawerOpen, setAiDrawerOpen] = useState<boolean>(false);
  const [pendingAiPrompt, setPendingAiPrompt] = useState<{ id: number; prompt: string } | null>(
    null
  );

  const consumePendingAiPrompt = useCallback(() => {
    setPendingAiPrompt(null);
  }, []);

  const askAiAboutWard = useCallback(
    (neighbourhoodId: string, prompt?: string) => {
      setSelectedNeighbourhoodId(neighbourhoodId);
      const nb = neighbourhoods.find((n) => n.id === neighbourhoodId);
      const wardLabel = nb ? nb.name : neighbourhoodId;
      setPendingAiPrompt({
        id: Date.now(),
        prompt:
          prompt ||
          `Explain the health risk, key contributing inputs, and recommended preventive actions for ${wardLabel}.`,
      });
      setAiDrawerOpen(true);
    },
    [neighbourhoods]
  );

  const recordAiMlPredictions = useCallback((map: Record<string, MlPredictionResult>) => {
    const entries = Object.entries(map).filter(([k]) =>
      neighbourhoods.some((nb) => nb.id === k)
    );
    if (entries.length > 0) {
      setMlPredictions((prev) => ({
        ...prev,
        ...Object.fromEntries(entries),
      }));
      setMlStatus('connected');
      setMlError(null);
      setLastMlSyncAt(new Date().toISOString());
    }
  }, [neighbourhoods]);

  useEffect(() => {
    try {
      localStorage.setItem(EMAIL_STORAGE_KEY, JSON.stringify(emailNotifications));
    } catch {
      // ignore storage quota errors
    }
  }, [emailNotifications]);

  const backendMode: 'firestore' | 'local-demo' = currentUser ? 'firestore' : 'local-demo';

  // Fetch live Open-Meteo weather for Indore
  const refreshWeather = useCallback(async () => {
    setWeatherLoading(true);
    const snapshot = await fetchIndoreLiveWeather();
    setWeather(snapshot);
    setWeatherLoading(false);
  }, []);

  useEffect(() => {
    refreshWeather();
  }, [refreshWeather]);

  // Run batch inference on configured FastAPI ML service (XGBoost + Random Forest)
  const executeBatchMlScoring = useCallback(
    async (
      targetUrl: string,
      nbList: Neighbourhood[],
      repList: CommunityReport[],
      envList: EnvironmentalObservation[],
      weatherSnap: WeatherSnapshot | null,
      demoRows: ColabSampleRow[],
      useDemoRows: boolean
    ): Promise<{ ok: boolean; message: string; map: Record<string, MlPredictionResult> }> => {
      const normalizedUrl = normalizeApiBaseUrl(targetUrl);
      if (!normalizedUrl) {
        setMlStatus('unconfigured');
        setMlError(
          'FastAPI ML backend URL is not configured. Set VITE_ML_API_URL or connect your Python backend URL in Settings.'
        );
        setMlPredictions({});
        return { ok: false, message: 'FastAPI ML backend URL is not configured.', map: {} };
      }

      setMlStatus('connecting');
      setMlError(null);
      try {
        const health = await checkMlBackendHealth(normalizedUrl);
        setMlHealth(health);
        if (!health.models_loaded) {
          const msg =
            health.errors?.length > 0
              ? `GET ${normalizedUrl}/health reported models_loaded: false (${health.errors.join('; ')})`
              : `GET ${normalizedUrl}/health returned status="${health.status}" with models_loaded: false.`;
          setMlStatus('unavailable');
          setMlError(msg);
          setMlPredictions({});
          return { ok: false, message: msg, map: {} };
        }

        const payloads = nbList.map((nb, idx) => {
          const matchingColab = useDemoRows
            ? demoRows.find((r) => r.neighbourhood_id === nb.id) ??
              (demoRows.length > 0 ? demoRows[idx % demoRows.length] : null)
            : null;
          return extractWardMlFeatures(nb, repList, envList, weatherSnap, matchingColab);
        });

        const predictions = await predictBatchNeighbourhoods(normalizedUrl, payloads);
        const map: Record<string, MlPredictionResult> = {};
        predictions.forEach((pred, idx) => {
          const nbId = nbList[idx]?.id ?? pred.neighbourhood_id;
          map[nbId] = pred;
        });

        setMlPredictions(map);
        setMlStatus('connected');
        setMlError(null);
        setLastMlSyncAt(new Date().toISOString());
        return {
          ok: true,
          message: `Connected via GET ${normalizedUrl}/health (models_loaded: true) and scored ${predictions.length} wards via POST ${normalizedUrl}/predict.`,
          map,
        };
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : `ML Prediction API unavailable (${normalizedUrl}).`;
        setMlStatus('unavailable');
        setMlError(msg);
        setMlPredictions({});
        return { ok: false, message: msg, map: {} };
      }
    },
    []
  );

  // Automatically score configured ML backend on startup once weather settles
  useEffect(() => {
    if (mlApiUrl && !weatherLoading && neighbourhoods.length > 0 && lastMlSyncAt === null && mlStatus === 'connecting') {
      executeBatchMlScoring(
        mlApiUrl,
        neighbourhoods,
        reports,
        environmental,
        weather,
        colabSampleRows,
        colabDemoActive
      );
    }
  }, [
    colabDemoActive,
    colabSampleRows,
    environmental,
    executeBatchMlScoring,
    lastMlSyncAt,
    mlApiUrl,
    mlStatus,
    neighbourhoods,
    reports,
    weather,
    weatherLoading,
  ]);

  // Persist local demo state whenever unauthenticated
  useEffect(() => {
    if (!currentUser) {
      saveLocalState({
        neighbourhoods,
        reports,
        environmental,
        alerts,
        preventionActions,
        config,
      });
    }
  }, [currentUser, neighbourhoods, reports, environmental, alerts, preventionActions, config]);

  // Seed Firestore workspace for newly signed-in user if empty
  const seedFirestoreWorkspace = useCallback(async (uid: string) => {
    const seed = buildIndoreSeedData();
    const prefix = uid.slice(0, 8);
    const scopeId = (id: string) => `${prefix}_${id}`;

    const nbBatch = writeBatch(db);
    for (const nb of seed.neighbourhoods) {
      const docId = scopeId(nb.id);
      nbBatch.set(doc(db, 'neighbourhoods', docId), {
        ...nb,
        id: docId,
        ownerUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    try {
      await nbBatch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'batch_seed_neighbourhoods');
    }

    const depBatch = writeBatch(db);
    for (const rep of seed.reports) {
      const docId = scopeId(rep.id);
      depBatch.set(doc(db, 'community_reports', docId), {
        ...rep,
        id: docId,
        neighbourhoodId: scopeId(rep.neighbourhoodId),
        ownerUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const env of seed.environmental) {
      const docId = scopeId(env.id);
      depBatch.set(doc(db, 'environmental_observations', docId), {
        ...env,
        id: docId,
        neighbourhoodId: scopeId(env.neighbourhoodId),
        ownerUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const alt of seed.alerts) {
      const docId = scopeId(alt.id);
      depBatch.set(doc(db, 'alerts', docId), {
        ...alt,
        id: docId,
        neighbourhoodId: scopeId(alt.neighbourhoodId),
        ownerUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const act of seed.preventionActions) {
      const docId = scopeId(act.id);
      depBatch.set(doc(db, 'prevention_actions', docId), {
        ...act,
        id: docId,
        neighbourhoodId: scopeId(act.neighbourhoodId),
        ownerUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    try {
      await depBatch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'batch_seed_workspace');
    }
  }, []);

  // Auth listener + Firestore realtime sync
  useEffect(() => {
    let unsubNb: (() => void) | undefined;
    let unsubRep: (() => void) | undefined;
    let unsubEnv: (() => void) | undefined;
    let unsubAlt: (() => void) | undefined;
    let unsubAct: (() => void) | undefined;

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      setCurrentUser(user);
      setAuthReady(true);

      // Clean up previous listeners
      unsubNb?.();
      unsubRep?.();
      unsubEnv?.();
      unsubAlt?.();
      unsubAct?.();

      if (!user) {
        setUserProfile(null);
        setFirestoreStatus('Demo mode (browser persistence) — sign in to sync with Cloud Firestore');
        return;
      }

      setIsSyncing(true);
      try {
        const conn = await testFirestoreConnection();
        setFirestoreStatus(conn.message);

        // Ensure user profile & private PII record exist
        const userRef = doc(db, 'users', user.uid);
        let snap;
        try {
          snap = await getDoc(userRef);
        } catch (err) {
          handleFirestoreError(err, OperationType.GET, `users/${user.uid}`);
        }

        const isAdminEmail = user.email === 'diyabajpai98@gmail.com';
        if (!snap.exists()) {
          try {
            await setDoc(userRef, {
              uid: user.uid,
              displayName: (user.displayName || 'Public Health Officer').slice(0, 100),
              role: 'health_officer',
              department: 'Indore Urban Health Surveillance',
              assignedZone: 'Indore Municipal Area',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            if (user.email) {
              await setDoc(doc(db, 'users', user.uid, 'private', 'info'), {
                uid: user.uid,
                email: user.email.slice(0, 200),
                updatedAt: serverTimestamp(),
              });
            }
          } catch (err) {
            handleFirestoreError(err, OperationType.CREATE, `users/${user.uid}`);
          }
          setUserProfile({
            uid: user.uid,
            displayName: user.displayName || 'Public Health Officer',
            email: user.email || undefined,
            role: isAdminEmail ? 'administrator' : 'health_officer',
            department: 'Indore Urban Health Surveillance',
            assignedZone: 'Indore Municipal Area',
          });
        } else {
          const d = snap.data();
          setUserProfile({
            uid: user.uid,
            displayName: String(d.displayName || user.displayName || 'Officer'),
            email: user.email || undefined,
            role: isAdminEmail ? 'administrator' : (d.role ?? 'health_officer'),
            department: String(d.department || 'Indore Urban Health Surveillance'),
            assignedZone: String(d.assignedZone || 'Indore Municipal Area'),
          });
        }

        // Check if workspace has neighbourhoods; seed if empty
        const nbQuery = query(
          collection(db, 'neighbourhoods'),
          where('ownerUid', '==', user.uid)
        );
        let existingNb;
        try {
          existingNb = await getDocs(nbQuery);
        } catch (err) {
          handleFirestoreError(err, OperationType.LIST, 'neighbourhoods');
        }

        if (existingNb.empty) {
          await seedFirestoreWorkspace(user.uid);
        }

        // Attach real-time onSnapshot listeners
        unsubNb = onSnapshot(
          query(collection(db, 'neighbourhoods'), where('ownerUid', '==', user.uid)),
          (s) => {
            const list = s.docs.map((docSnap) => docSnap.data() as Neighbourhood);
            if (list.length > 0) setNeighbourhoods(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'neighbourhoods')
        );

        unsubRep = onSnapshot(
          query(collection(db, 'community_reports'), where('ownerUid', '==', user.uid)),
          (s) => {
            const list = s.docs.map((docSnap) => docSnap.data() as CommunityReport);
            setReports(
              list.sort(
                (a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime()
              )
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'community_reports')
        );

        unsubEnv = onSnapshot(
          query(collection(db, 'environmental_observations'), where('ownerUid', '==', user.uid)),
          (s) => {
            const list = s.docs.map((docSnap) => docSnap.data() as EnvironmentalObservation);
            setEnvironmental(
              list.sort(
                (a, b) => new Date(b.observedAt).getTime() - new Date(a.observedAt).getTime()
              )
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'environmental_observations')
        );

        unsubAlt = onSnapshot(
          query(collection(db, 'alerts'), where('ownerUid', '==', user.uid)),
          (s) => {
            const list = s.docs.map((docSnap) => docSnap.data() as HealthAlert);
            setAlerts(
              list.sort(
                (a, b) => new Date(b.alertDate).getTime() - new Date(a.alertDate).getTime()
              )
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'alerts')
        );

        unsubAct = onSnapshot(
          query(collection(db, 'prevention_actions'), where('ownerUid', '==', user.uid)),
          (s) => {
            const list = s.docs.map((docSnap) => docSnap.data() as PreventionAction);
            setPreventionActions(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'prevention_actions')
        );
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Failed to initialize Cloud Firestore');
      } finally {
        setIsSyncing(false);
      }
    });

    return () => {
      unsubAuth();
      unsubNb?.();
      unsubRep?.();
      unsubEnv?.();
      unsubAlt?.();
      unsubAct?.();
    };
  }, [seedFirestoreWorkspace]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Google Sign-In cancelled or failed.'
      );
    }
  }, []);

  const signOutUser = useCallback(async () => {
    setAuthError(null);
    await signOut(auth);
    const local = loadLocalState();
    setNeighbourhoods(local.neighbourhoods);
    setReports(local.reports);
    setEnvironmental(local.environmental);
    setAlerts(local.alerts);
    setPreventionActions(local.preventionActions);
  }, []);

  // Deterministic baseline Risk Assessments enriched with live FastAPI ML model outputs when connected
  const assessments = useMemo(() => {
    return neighbourhoods
      .map((nb) => {
        const baseline = assessNeighbourhoodRisk(nb, reports, environmental, weather, config);
        const ml = mlPredictions[nb.id];
        if (!ml) {
          return {
            ...baseline,
            assessmentSource: 'rule-baseline' as const,
          };
        }

        const mlScore = Math.min(100, Math.max(0, Math.round(ml.predicted_risk_score)));
        const mlFactorsText = ml.contributing_factors.map(
          (f) =>
            `[ML ${f.importance_pct.toFixed(0)}% wt] ${f.label}: ${f.value} (${f.direction.replace('_', ' ')})`
        );

        return {
          ...baseline,
          riskScore: mlScore,
          classification: ml.normalized_classification,
          contributingSignals: [
            `ML Priority: ${ml.investigation_priority} (${ml.model_metadata.classifier_model} + ${ml.model_metadata.regressor_model})`,
            ...mlFactorsText,
            ...baseline.contributingSignals.slice(0, 2),
          ],
          explanation: `${ml.investigation_priority} for ${nb.name} (XGBoost category: ${ml.predicted_risk_category}; Random Forest score: ${ml.predicted_risk_score.toFixed(1)}/100). Recommended action: ${ml.recommended_preventive_action} Early-warning prioritisation only — requires verification.`,
          assessmentSource: 'ml-model' as const,
          mlPrediction: ml,
        };
      })
      .sort((a, b) => b.riskScore - a.riskScore);
  }, [neighbourhoods, reports, environmental, weather, config, mlPredictions]);

  // Synchronize contextual prevention actions (rule-based + live ML recommendations)
  const mergedPreventionActions = useMemo(() => {
    const baseMerged = mergePreventionActions(assessments, preventionActions);
    const mlActions: PreventionAction[] = [];

    for (const a of assessments) {
      const ml = a.mlPrediction;
      if (!ml) continue;
      if (ml.normalized_classification === 'Normal' && ml.predicted_risk_score < 30) continue;

      const mlId = `act_ml_${a.neighbourhood.id}`;
      const persisted = preventionActions.find((p) => p.id === mlId);
      const priority: PreventionAction['priority'] =
        ml.normalized_classification === 'High priority'
          ? 'Urgent'
          : ml.normalized_classification === 'Elevated'
            ? 'Elevated'
            : 'Routine';

      const rawTitle = `ML Action (${ml.predicted_risk_category}): ${ml.investigation_priority}`;
      const rawRationale = `${ml.recommended_preventive_action} [Models: ${ml.model_metadata.classifier_model} / ${ml.model_metadata.regressor_model}]`;

      mlActions.push({
        id: mlId,
        neighbourhoodId: a.neighbourhood.id,
        neighbourhoodName: a.neighbourhood.name,
        title: rawTitle.length > 156 ? `${rawTitle.slice(0, 153)}...` : rawTitle,
        rationale: rawRationale.length > 395 ? `${rawRationale.slice(0, 392)}...` : rawRationale,
        priority,
        status: persisted?.status ?? 'Suggested',
        isSimulated: colabDemoActive || a.neighbourhood.isSimulated,
        createdAt: ml.model_metadata.predicted_at,
      });
    }

    const mlIds = new Set(mlActions.map((x) => x.id));
    const filteredBase = baseMerged.filter((x) => !mlIds.has(x.id));
    return [...mlActions, ...filteredBase];
  }, [assessments, colabDemoActive, preventionActions]);

  const setAndTestMlApiUrl = useCallback(
    async (rawUrl: string) => {
      const cleaned = normalizeApiBaseUrl(rawUrl);
      setMlApiUrl(cleaned);
      try {
        localStorage.setItem(ML_API_URL_STORAGE_KEY, cleaned);
      } catch {
        // ignore storage errors
      }

      if (!cleaned) {
        setMlStatus('unconfigured');
        setMlHealth(null);
        setMlPredictions({});
        setMlError('FastAPI ML backend URL cleared.');
        return { ok: false, message: 'FastAPI ML backend URL cleared.' };
      }

      return executeBatchMlScoring(
        cleaned,
        neighbourhoods,
        reports,
        environmental,
        weather,
        colabSampleRows,
        colabDemoActive
      );
    },
    [
      colabDemoActive,
      colabSampleRows,
      environmental,
      executeBatchMlScoring,
      neighbourhoods,
      reports,
      weather,
    ]
  );

  const refreshMlPredictions = useCallback(async () => {
    return executeBatchMlScoring(
      mlApiUrl,
      neighbourhoods,
      reports,
      environmental,
      weather,
      colabSampleRows,
      colabDemoActive
    );
  }, [
    colabDemoActive,
    colabSampleRows,
    environmental,
    executeBatchMlScoring,
    mlApiUrl,
    neighbourhoods,
    reports,
    weather,
  ]);

  const runSingleMlPrediction = useCallback(
    async (payload: MlFeaturePayload) => {
      const base = normalizeApiBaseUrl(mlApiUrl);
      if (!base) {
        const msg = 'FastAPI ML backend URL is not configured. Add it in Settings to run ML inference.';
        setMlStatus('unconfigured');
        setMlError(msg);
        return { ok: false, message: msg };
      }

      setMlStatus('connecting');
      try {
        const result = await predictSingleNeighbourhood(base, payload);
        setMlPredictions((prev) => ({
          ...prev,
          [payload.neighbourhood_id]: result,
        }));
        setMlStatus('connected');
        setMlError(null);
        setLastMlSyncAt(new Date().toISOString());
        return {
          ok: true,
          message: `ML prediction received: ${result.predicted_risk_category} (${result.predicted_risk_score.toFixed(1)}/100).`,
          result,
        };
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : `POST ${base}/predict failed.`;
        setMlStatus('unavailable');
        setMlError(msg);
        return { ok: false, message: msg };
      }
    },
    [mlApiUrl]
  );

  const loadColabSampleFromBackend = useCallback(async () => {
    const base = normalizeApiBaseUrl(mlApiUrl);
    if (!base) {
      const msg =
        'Configure your FastAPI ML backend URL first to fetch healthshield_sample_data.csv from the server, or upload the CSV file directly.';
      setMlError(msg);
      return { ok: false, message: msg };
    }
    try {
      const rows = await fetchColabSampleData(base, 25);
      setColabSampleRows(rows);
      setColabDemoActive(true);
      const batchRes = await executeBatchMlScoring(
        base,
        neighbourhoods,
        reports,
        environmental,
        weather,
        rows,
        true
      );
      return {
        ok: true,
        message: `Loaded ${rows.length} synthetic Colab demonstration rows from FastAPI /sample-data. ${batchRes.message}`,
      };
    } catch (err) {
      const msg =
        err instanceof Error
          ? `${err.message} (You can upload healthshield_sample_data.csv directly in Risk Intelligence.)`
          : 'Failed to load Colab /sample-data.';
      return { ok: false, message: msg };
    }
  }, [environmental, executeBatchMlScoring, mlApiUrl, neighbourhoods, reports, weather]);

  const importColabSampleCsv = useCallback(
    async (csvText: string) => {
      try {
        const rows = parseColabCsvText(csvText);
        setColabSampleRows(rows);
        setColabDemoActive(true);

        if (mlApiUrl) {
          const batchRes = await executeBatchMlScoring(
            mlApiUrl,
            neighbourhoods,
            reports,
            environmental,
            weather,
            rows,
            true
          );
          return {
            ok: true,
            message: `Imported ${rows.length} synthetic Colab CSV rows. ${
              batchRes.ok ? batchRes.message : `ML API offline: ${batchRes.message}`
            }`,
          };
        }

        return {
          ok: true,
          message: `Imported ${rows.length} synthetic Colab CSV rows. Connect your FastAPI ML backend URL in Settings to generate XGBoost & Random Forest predictions for these rows.`,
        };
      } catch (err) {
        return {
          ok: false,
          message: err instanceof Error ? err.message : 'Unable to parse CSV file.',
        };
      }
    },
    [environmental, executeBatchMlScoring, mlApiUrl, neighbourhoods, reports, weather]
  );

  const clearColabDemo = useCallback(() => {
    setColabDemoActive(false);
    setColabSampleRows([]);
    if (mlApiUrl) {
      executeBatchMlScoring(
        mlApiUrl,
        neighbourhoods,
        reports,
        environmental,
        weather,
        [],
        false
      );
    }
  }, [environmental, executeBatchMlScoring, mlApiUrl, neighbourhoods, reports, weather]);

  const createEmailDispatchRecord = useCallback(
    (
      alert: HealthAlert,
      triggerReason: 'Score Exceeded 75' | 'Manual Resend',
      recipientOfficerOverride?: string
    ): EmailNotificationLog => {
      const officer =
        recipientOfficerOverride && recipientOfficerOverride !== 'Unassigned'
          ? recipientOfficerOverride
          : alert.assignedOfficer !== 'Unassigned'
            ? alert.assignedOfficer
            : 'Dr. Farhan Siddiqui (District RRT Coordinator)';
      const email =
        OFFICER_EMAIL_DIRECTORY[officer] ?? 'rrt.duty.desk@indorehealth.demo';
      const topSignal = alert.triggeringSignals[0] ?? 'Multi-signal anomaly threshold exceeded.';
      return {
        id: makeDocId('eml'),
        alertId: alert.id,
        alertCode: alert.alertCode,
        neighbourhoodId: alert.neighbourhoodId,
        neighbourhoodName: alert.neighbourhoodName,
        riskScore: alert.riskScore,
        recipientOfficer: officer,
        recipientEmail: email,
        subject: `[HEALTH HORIZON PRIORITY] Anomaly Score ${alert.riskScore}/100 in ${alert.neighbourhoodName} (${alert.alertCode})`,
        bodyPreview: `Potential anomaly requiring verification in ${alert.neighbourhoodName} (${alert.classification}). Trigger: ${topSignal}`,
        triggerReason,
        status: 'Simulated Dispatch',
        sentAt: new Date().toISOString(),
      };
    },
    []
  );

  // Helper to evaluate and generate/update an alert when new signals arrive (uses live ML prediction if FastAPI connected)
  const evaluateAndSyncAlert = useCallback(
    async (
      nbId: string,
      nextReports: CommunityReport[],
      nextEnv: EnvironmentalObservation[]
    ): Promise<{ score: number; mlUsed: boolean; mlMessage?: string }> => {
      const nb = neighbourhoods.find((n) => n.id === nbId);
      if (!nb) return { score: 0, mlUsed: false };

      const updatedAssessment = assessNeighbourhoodRisk(nb, nextReports, nextEnv, weather, config);
      let score = updatedAssessment.riskScore;
      let finalClassification = updatedAssessment.classification;
      let finalSignals = updatedAssessment.contributingSignals.slice(0, 12);
      let mlUsed = false;
      let mlMessage: string | undefined;

      if (mlApiUrl) {
        try {
          const features = extractWardMlFeatures(nb, nextReports, nextEnv, weather, null);
          const mlPred = await predictSingleNeighbourhood(mlApiUrl, features);
          setMlPredictions((prev) => ({ ...prev, [nb.id]: mlPred }));
          setMlStatus('connected');
          setMlError(null);
          setLastMlSyncAt(new Date().toISOString());

          score = Math.min(100, Math.max(0, Math.round(mlPred.predicted_risk_score)));
          finalClassification = mlPred.normalized_classification;
          finalSignals = [
            `ML Model (${mlPred.model_metadata.classifier_model} + ${mlPred.model_metadata.regressor_model}): ${mlPred.predicted_risk_category} (${score}/100)`,
            ...mlPred.contributing_factors.map(
              (f) => `${f.label}: ${f.value} (${f.importance_pct.toFixed(0)}% weight)`
            ),
            mlPred.recommended_preventive_action,
          ].slice(0, 12);
          mlUsed = true;
          mlMessage = `ML prediction: ${mlPred.predicted_risk_category} (${mlPred.predicted_risk_score.toFixed(1)}/100)`;
        } catch (err) {
          const errMsg = err instanceof Error ? err.message : `POST ${mlApiUrl}/predict failed`;
          setMlStatus('unavailable');
          setMlError(errMsg);
          setMlPredictions((prev) => {
            const copy = { ...prev };
            delete copy[nb.id];
            return copy;
          });
          mlMessage = `ML prediction failed (${errMsg}) — baseline score shown instead`;
        }
      }

      // Check if an open alert already exists for this neighbourhood
      const existingOpen = alerts.find(
        (a) =>
          a.neighbourhoodId === nbId &&
          a.status !== 'Resolved' &&
          a.status !== 'Dismissed'
      );

      let activeAlertForDispatch: HealthAlert | null = null;

      if (score >= config.elevatedThreshold) {
        if (existingOpen) {
          const updatedAlert: HealthAlert = {
            ...existingOpen,
            riskScore: score,
            classification: finalClassification,
            triggeringSignals: finalSignals,
            updatedAt: new Date().toISOString(),
          };
          activeAlertForDispatch = updatedAlert;
          if (currentUser) {
            try {
              await updateDoc(doc(db, 'alerts', existingOpen.id), {
                riskScore: updatedAlert.riskScore,
                classification: updatedAlert.classification,
                triggeringSignals: updatedAlert.triggeringSignals,
                updatedAt: serverTimestamp(),
              });
            } catch (err) {
              handleFirestoreError(err, OperationType.UPDATE, `alerts/${existingOpen.id}`);
            }
          } else {
            setAlerts((prev) => prev.map((a) => (a.id === existingOpen.id ? updatedAlert : a)));
          }
        } else {
          const newId = makeDocId('alt');
          const codeNum = String(alerts.length + 16).padStart(3, '0');
          const nowIso = new Date().toISOString();
          const newAlert: HealthAlert = {
            id: newId,
            alertCode: `ALT-IND-2026-${codeNum}`,
            neighbourhoodId: nb.id,
            neighbourhoodName: nb.name,
            alertDate: nowIso,
            riskScore: score,
            classification: finalClassification,
            status: 'New',
            triggeringSignals: finalSignals,
            assignedOfficer: 'Unassigned',
            investigationNotes: [
              {
                id: makeDocId('note'),
                author: mlUsed ? 'HealthHorizon ML Surveillance Engine' : 'Automated Surveillance Engine',
                timestamp: nowIso,
                note: `Potential anomaly detected (${score}/100, ${finalClassification}). Verification required before classifying as an outbreak.`,
              },
            ],
            outcomeSummary: '',
            isSimulated: false,
            updatedAt: nowIso,
          };
          activeAlertForDispatch = newAlert;

          if (currentUser) {
            try {
              await setDoc(doc(db, 'alerts', newId), {
                ...newAlert,
                ownerUid: currentUser.uid,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            } catch (err) {
              handleFirestoreError(err, OperationType.CREATE, `alerts/${newId}`);
            }
          } else {
            setAlerts((prev) => [newAlert, ...prev]);
          }
        }
      }

      // Automatically trigger mock email notification when anomaly score strictly exceeds 75
      if (score > 75 && activeAlertForDispatch) {
        const alreadyAutoDispatched = emailNotifications.some(
          (e) =>
            (e.alertId === activeAlertForDispatch!.id ||
              (e.neighbourhoodId === nb.id && e.riskScore > 75)) &&
            e.triggerReason === 'Score Exceeded 75'
        );
        if (!alreadyAutoDispatched) {
          const log = createEmailDispatchRecord(activeAlertForDispatch, 'Score Exceeded 75');
          setEmailNotifications((prev) => [log, ...prev]);
        }
      }

      return { score, mlUsed, mlMessage };
    },
    [
      alerts,
      config,
      createEmailDispatchRecord,
      currentUser,
      emailNotifications,
      mlApiUrl,
      neighbourhoods,
      weather,
    ]
  );

  const dispatchAlertEmailNotification = useCallback(
    async (alertId: string, recipientOfficerOverride?: string) => {
      const target = alerts.find((a) => a.id === alertId);
      if (!target) {
        return { ok: false, message: 'Alert not found.' };
      }
      if (target.riskScore <= 75) {
        return {
          ok: false,
          message: `Officer email notifications only trigger when anomaly score exceeds 75 (current: ${target.riskScore}/100).`,
        };
      }
      const log = createEmailDispatchRecord(target, 'Manual Resend', recipientOfficerOverride);
      setEmailNotifications((prev) => [log, ...prev]);

      // Also record an audit note inside the alert workflow
      const auditNote = {
        id: makeDocId('note'),
        author: 'Notification Dispatch Simulator',
        timestamp: log.sentAt,
        note: `[Simulated Email] Sent priority advisory to ${log.recipientOfficer} (${log.recipientEmail}) for score ${target.riskScore}/100.`,
      };
      const nextNotes = [...target.investigationNotes, auditNote];
      if (currentUser) {
        try {
          await updateDoc(doc(db, 'alerts', target.id), {
            investigationNotes: nextNotes.slice(-50),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `alerts/${target.id}`);
        }
      } else {
        setAlerts((prev) =>
          prev.map((a) =>
            a.id === target.id
              ? { ...a, investigationNotes: nextNotes, updatedAt: log.sentAt }
              : a
          )
        );
      }

      return {
        ok: true,
        message: `Simulated email dispatched to ${log.recipientOfficer} (${log.recipientEmail}).`,
        log,
      };
    },
    [alerts, createEmailDispatchRecord, currentUser]
  );

  // Submit anonymous community report with validation & duplicate safeguard
  const submitCommunityReport = useCallback(
    async (input: ReportSubmissionInput) => {
      const nb = neighbourhoods.find((n) => n.id === input.neighbourhoodId);
      if (!nb) {
        return { ok: false, message: 'Please select a valid monitored neighbourhood.' };
      }

      const approxLocation = input.approxLocation.trim();
      const description = input.description.trim();

      if (approxLocation.length < 3 || approxLocation.length > 160) {
        return {
          ok: false,
          message: 'Approximate location must be between 3 and 160 characters.',
        };
      }
      if (containsPiiPattern(approxLocation) || containsPiiPattern(description)) {
        return {
          ok: false,
          message:
            'Privacy safeguard: Do not include phone numbers or email addresses in anonymous community reports.',
        };
      }
      if (!Number.isInteger(input.peopleAffected) || input.peopleAffected < 1 || input.peopleAffected > 500) {
        return { ok: false, message: 'People affected must be a whole number between 1 and 500.' };
      }
      if (!input.onsetDate) {
        return { ok: false, message: 'Please provide the date symptoms started.' };
      }
      const onsetMs = new Date(input.onsetDate).getTime();
      if (Number.isNaN(onsetMs) || onsetMs > Date.now() + 86400 * 1000) {
        return { ok: false, message: 'Symptom onset date cannot be in the future.' };
      }

      // Duplicate submission safeguard
      const cooldownMs = config.duplicateCooldownMinutes * 60 * 1000;
      const isDuplicate = reports.some(
        (r) =>
          r.neighbourhoodId === input.neighbourhoodId &&
          r.symptomCategory === input.symptomCategory &&
          r.approxLocation.toLowerCase() === approxLocation.toLowerCase() &&
          Date.now() - new Date(r.submittedAt).getTime() < cooldownMs
      );
      if (isDuplicate) {
        return {
          ok: false,
          message: `Duplicate safeguard: A matching ${input.symptomCategory} report for "${approxLocation}" was already logged within the last ${config.duplicateCooldownMinutes} minutes.`,
        };
      }

      const jitterLat = (Math.random() - 0.5) * 0.003;
      const jitterLng = (Math.random() - 0.5) * 0.003;
      const nowIso = new Date().toISOString();
      const reportId = makeDocId('rep');

      const newReport: CommunityReport = {
        id: reportId,
        neighbourhoodId: nb.id,
        neighbourhoodName: nb.name,
        approxLocation,
        lat: Number((nb.lat + jitterLat).toFixed(5)),
        lng: Number((nb.lng + jitterLng).toFixed(5)),
        symptomCategory: input.symptomCategory,
        peopleAffected: input.peopleAffected,
        onsetDate: input.onsetDate,
        environmentalObservation: input.environmentalObservation || 'None',
        description: description.slice(0, 500),
        submittedAt: nowIso,
        isSimulated: false,
      };

      const nextReports = [newReport, ...reports];

      if (currentUser) {
        try {
          await setDoc(doc(db, 'community_reports', reportId), {
            ...newReport,
            ownerUid: currentUser.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `community_reports/${reportId}`);
        }
      } else {
        setReports(nextReports);
      }

      const evalRes = await evaluateAndSyncAlert(nb.id, nextReports, environmental);

      return {
        ok: true,
        message: `Anonymous report logged for ${nb.name}. ${
          evalRes.mlUsed
            ? evalRes.mlMessage
            : `Baseline score recalculated to ${evalRes.score}/100${
                evalRes.mlMessage ? ` (${evalRes.mlMessage})` : ''
              }.`
        }`,
        report: newReport,
        newScore: evalRes.score,
      };
    },
    [config.duplicateCooldownMinutes, currentUser, environmental, evaluateAndSyncAlert, neighbourhoods, reports]
  );

  // Add environmental hazard observation
  const addEnvironmentalObservation = useCallback(
    async (input: EnvObservationInput) => {
      const nb = neighbourhoods.find((n) => n.id === input.neighbourhoodId);
      if (!nb) return { ok: false, message: 'Select a valid neighbourhood.' };

      const obsId = makeDocId('env');
      const nowIso = new Date().toISOString();
      const newObs: EnvironmentalObservation = {
        id: obsId,
        neighbourhoodId: nb.id,
        neighbourhoodName: nb.name,
        type: input.type,
        severity: input.severity,
        rainfallMm24h: Number(Math.max(0, Math.min(1000, input.rainfallMm24h)).toFixed(1)),
        temperatureC: Number(Math.max(-20, Math.min(65, input.temperatureC)).toFixed(1)),
        lat: Number((nb.lat + (Math.random() - 0.5) * 0.0025).toFixed(5)),
        lng: Number((nb.lng + (Math.random() - 0.5) * 0.0025).toFixed(5)),
        notes: input.notes.trim().slice(0, 400) || `${input.type} observed in ${nb.name}.`,
        observedAt: nowIso,
        isSimulated: false,
      };

      const nextEnv = [newObs, ...environmental];

      if (currentUser) {
        try {
          await setDoc(doc(db, 'environmental_observations', obsId), {
            ...newObs,
            ownerUid: currentUser.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `environmental_observations/${obsId}`);
        }
      } else {
        setEnvironmental(nextEnv);
      }

      const evalRes = await evaluateAndSyncAlert(nb.id, reports, nextEnv);

      return {
        ok: true,
        message: `${input.type} observation recorded for ${nb.name}. ${
          evalRes.mlUsed
            ? evalRes.mlMessage
            : `Updated baseline risk score: ${evalRes.score}/100${
                evalRes.mlMessage ? ` (${evalRes.mlMessage})` : ''
              }.`
        }`,
      };
    },
    [currentUser, environmental, evaluateAndSyncAlert, neighbourhoods, reports]
  );

  // Update alert investigation workflow
  const updateAlertWorkflow = useCallback(
    async (
      alertId: string,
      updates: {
        status?: AlertStatus;
        assignedOfficer?: string;
        newNote?: string;
        outcomeSummary?: string;
      }
    ) => {
      const target = alerts.find((a) => a.id === alertId);
      if (!target) return { ok: false, message: 'Alert record not found.' };

      const nextNotes = [...target.investigationNotes];
      if (updates.newNote && updates.newNote.trim()) {
        nextNotes.push({
          id: makeDocId('note'),
          author: userProfile?.displayName || updates.assignedOfficer || target.assignedOfficer || 'Health Officer',
          timestamp: new Date().toISOString(),
          note: updates.newNote.trim().slice(0, 400),
        });
      }

      const nextStatus = updates.status ?? target.status;
      const nextOfficer = updates.assignedOfficer ?? target.assignedOfficer;
      const nextOutcome =
        updates.outcomeSummary !== undefined ? updates.outcomeSummary.slice(0, 600) : target.outcomeSummary;

      if (currentUser) {
        try {
          await updateDoc(doc(db, 'alerts', alertId), {
            status: nextStatus,
            assignedOfficer: nextOfficer,
            investigationNotes: nextNotes.slice(-50),
            outcomeSummary: nextOutcome,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `alerts/${alertId}`);
        }
      } else {
        setAlerts((prev) =>
          prev.map((a) =>
            a.id === alertId
              ? {
                  ...a,
                  status: nextStatus,
                  assignedOfficer: nextOfficer,
                  investigationNotes: nextNotes,
                  outcomeSummary: nextOutcome,
                  updatedAt: new Date().toISOString(),
                }
              : a
          )
        );
      }

      return { ok: true, message: `Alert ${target.alertCode} updated (${nextStatus}).` };
    },
    [alerts, currentUser, userProfile?.displayName]
  );

  const updatePreventionActionStatus = useCallback(
    async (actionId: string, status: PreventionAction['status']) => {
      const existing = preventionActions.find((a) => a.id === actionId);
      if (existing) {
        if (currentUser) {
          try {
            await updateDoc(doc(db, 'prevention_actions', actionId), {
              status,
              updatedAt: serverTimestamp(),
            });
          } catch (err) {
            handleFirestoreError(err, OperationType.UPDATE, `prevention_actions/${actionId}`);
          }
        } else {
          setPreventionActions((prev) =>
            prev.map((a) => (a.id === actionId ? { ...a, status } : a))
          );
        }
      } else {
        // Persist generated action with updated status
        const gen = mergedPreventionActions.find((a) => a.id === actionId);
        if (!gen) return;
        const created: PreventionAction = { ...gen, status };
        if (currentUser) {
          try {
            await setDoc(doc(db, 'prevention_actions', actionId), {
              ...created,
              ownerUid: currentUser.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } catch (err) {
            handleFirestoreError(err, OperationType.CREATE, `prevention_actions/${actionId}`);
          }
        } else {
          setPreventionActions((prev) => [created, ...prev]);
        }
      }
    },
    [currentUser, mergedPreventionActions, preventionActions]
  );

  const updateRiskConfig = useCallback((next: RiskEngineConfig) => {
    setConfig(next);
  }, []);

  // Interactive demo helper for Step 6: Simulate an unexpected symptom spike in a chosen ward
  const simulateClusterSpike = useCallback(
    async (neighbourhoodId: string, symptomCategory: SymptomCategory): Promise<string> => {
      const nb = neighbourhoods.find((n) => n.id === neighbourhoodId);
      if (!nb) return 'Neighbourhood not found';

      const today = new Date().toISOString().slice(0, 10);
      const nowIso = new Date().toISOString();
      const syntheticSpike: CommunityReport[] = [1, 2, 3].map((i) => ({
        id: makeDocId(`rep_spike_${i}`),
        neighbourhoodId: nb.id,
        neighbourhoodName: nb.name,
        approxLocation: `Simulated Demo Cluster Lane ${i} (${nb.name})`,
        lat: Number((nb.lat + (i - 2) * 0.0014).toFixed(5)),
        lng: Number((nb.lng + (i - 2) * 0.0011).toFixed(5)),
        symptomCategory,
        peopleAffected: 3 + i,
        onsetDate: today,
        environmentalObservation: symptomCategory === 'Diarrhoea' ? 'Water Supply Disruption' : 'Waterlogging',
        description: `SIMULATED SPIKE: Clustered ${symptomCategory.toLowerCase()} reports generated for presentation walkthrough.`,
        submittedAt: new Date(Date.now() - i * 1800 * 1000).toISOString(),
        isSimulated: true,
      }));

      const nextReports = [...syntheticSpike, ...reports];
      if (currentUser) {
        const batch = writeBatch(db);
        for (const r of syntheticSpike) {
          batch.set(doc(db, 'community_reports', r.id), {
            ...r,
            ownerUid: currentUser.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        try {
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, 'simulate_cluster_spike');
        }
      } else {
        setReports(nextReports);
      }

      const evalRes = await evaluateAndSyncAlert(nb.id, nextReports, environmental);
      return `Simulated ${syntheticSpike.length} ${symptomCategory} reports in ${nb.name}. ${
        evalRes.mlUsed
          ? evalRes.mlMessage
          : `Baseline anomaly score rose to ${evalRes.score}/100${
              evalRes.mlMessage ? ` (${evalRes.mlMessage})` : ''
            }.`
      }`;
    },
    [currentUser, environmental, evaluateAndSyncAlert, neighbourhoods, reports]
  );

  const resetSimulatedDataset = useCallback(async () => {
    const seed = buildIndoreSeedData();
    localStorage.removeItem(EMAIL_STORAGE_KEY);
    setEmailNotifications(loadInitialEmailDispatches());
    setColabDemoActive(false);
    setColabSampleRows([]);
    if (currentUser) {
      await seedFirestoreWorkspace(currentUser.uid);
    } else {
      setNeighbourhoods(seed.neighbourhoods);
      setReports(seed.reports);
      setEnvironmental(seed.environmental);
      setAlerts(seed.alerts);
      setPreventionActions(seed.preventionActions);
      setConfig(DEFAULT_RISK_CONFIG);
    }
  }, [currentUser, seedFirestoreWorkspace]);

  const value: HealthShieldContextValue = {
    authReady,
    currentUser,
    userProfile,
    backendMode,
    firestoreStatus,
    authError,
    isSyncing,
    signInWithGoogle,
    signOutUser,
    neighbourhoods,
    reports,
    environmental,
    alerts,
    preventionActions: mergedPreventionActions,
    config,
    assessments,
    weather,
    weatherLoading,
    refreshWeather,
    selectedNeighbourhoodId,
    setSelectedNeighbourhoodId,
    submitCommunityReport,
    addEnvironmentalObservation,
    updateAlertWorkflow,
    updatePreventionActionStatus,
    updateRiskConfig,
    simulateClusterSpike,
    resetSimulatedDataset,
    emailNotifications,
    dispatchAlertEmailNotification,
    mlApiUrl,
    mlStatus,
    mlError,
    mlHealth,
    mlPredictions,
    lastMlSyncAt,
    colabSampleRows,
    colabDemoActive,
    setAndTestMlApiUrl,
    refreshMlPredictions,
    runSingleMlPrediction,
    loadColabSampleFromBackend,
    importColabSampleCsv,
    clearColabDemo,
    aiDrawerOpen,
    setAiDrawerOpen,
    pendingAiPrompt,
    consumePendingAiPrompt,
    askAiAboutWard,
    recordAiMlPredictions,
  };

  return <HealthShieldContext.Provider value={value}>{children}</HealthShieldContext.Provider>;
};

export function useHealthShield() {
  const ctx = useContext(HealthShieldContext);
  if (!ctx) throw new Error('useHealthShield must be used inside HealthShieldProvider');
  return ctx;
}
