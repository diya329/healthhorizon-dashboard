import React, { useState } from 'react';
import { CheckCircle2, Cpu, LogIn, LogOut, RefreshCw, RotateCcw, Shield } from 'lucide-react';
import { useHealthShield } from '../context/HealthShieldContext';
import { DEFAULT_RISK_CONFIG } from '../data/indoreSeed';
import { firebaseProjectId, firestoreDatabaseId } from '../services/firebase';
import { DEFAULT_ML_API_URL, normalizeApiBaseUrl } from '../services/mlPredictionService';

export const SettingsPage: React.FC = () => {
  const {
    currentUser,
    userProfile,
    backendMode,
    firestoreStatus,
    authError,
    isSyncing,
    signInWithGoogle,
    signOutUser,
    config,
    updateRiskConfig,
    resetSimulatedDataset,
    mlApiUrl,
    mlStatus,
    mlError,
    mlHealth,
    setAndTestMlApiUrl,
    refreshMlPredictions,
    loadColabSampleFromBackend,
  } = useHealthShield();

  const [resetFeedback, setResetFeedback] = useState<string | null>(null);
  const [urlDraft, setUrlDraft] = useState(mlApiUrl);
  const [mlFeedback, setMlFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [testingMl, setTestingMl] = useState(false);

  const handleReset = async () => {
    await resetSimulatedDataset();
    setResetFeedback('Simulated Indore demonstration dataset restored cleanly.');
  };

  const handleTestAndSaveMlUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeApiBaseUrl(urlDraft);
    setUrlDraft(cleaned);
    setTestingMl(true);
    setMlFeedback(null);
    const res = await setAndTestMlApiUrl(cleaned);
    setMlFeedback(res);
    setTestingMl(false);
  };

  const handleRefreshPredictions = async () => {
    setTestingMl(true);
    const res = await refreshMlPredictions();
    setMlFeedback(res);
    setTestingMl(false);
  };

  const handleTestColabSample = async () => {
    setTestingMl(true);
    const res = await loadColabSampleFromBackend();
    setMlFeedback(res);
    setTestingMl(false);
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Python FastAPI ML Backend Connection */}
      <section className="bg-white border border-[#DDE2DC] rounded-[4px] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#ECEFE9] pb-3">
          <div>
            <div className="flex items-center gap-2">
              <Cpu className="w-4 h-4 text-[#267A70]" />
              <h2 className="text-base font-semibold text-[#252D2A]">
                Python FastAPI ML Backend Integration (.pkl Models)
              </h2>
            </div>
            <p className="text-xs text-[#5A6560] mt-0.5">
              Connect HealthHorizon to your deployed FastAPI inference service serving{' '}
              <code className="font-mono">healthshield_classifier.pkl</code>,{' '}
              <code className="font-mono">healthshield_regressor.pkl</code>,{' '}
              <code className="font-mono">healthshield_scaler.pkl</code>, and{' '}
              <code className="font-mono">healthshield_label_encoder.pkl</code>.
            </p>
          </div>
          <span
            className={`px-2 py-0.5 text-[11px] font-mono border rounded-[2px] ${
              mlStatus === 'connected'
                ? 'bg-[#EEF4F2] text-[#1F635B] border-[#BED9D3]'
                : mlStatus === 'unavailable'
                  ? 'bg-[#FBECEB] text-[#A23530] border-[#E8BFBC]'
                  : 'bg-[#FAFBF9] text-[#5A6560] border-[#DDE2DC]'
            }`}
          >
            {mlStatus === 'connected'
              ? 'ML MODELS CONNECTED'
              : mlStatus === 'unavailable'
                ? 'API UNAVAILABLE'
                : 'NOT CONFIGURED'}
          </span>
        </div>

        <form onSubmit={handleTestAndSaveMlUrl} className="space-y-3 text-xs">
          <div>
            <label className="block font-medium text-[#252D2A] mb-1">
              Public FastAPI Prediction Service URL (no credentials or API secrets)
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="url"
                value={urlDraft}
                onChange={(e) => setUrlDraft(e.target.value)}
                placeholder="https://healthhorizon-ml-api.onrender.com"
                className="flex-1 min-w-[260px] px-3 py-2 bg-white border border-[#CED4CC] rounded-[3px] font-mono text-xs focus:outline-none focus:border-[#267A70]"
              />
              <button
                type="submit"
                disabled={testingMl}
                className="px-3.5 py-2 bg-[#173C35] hover:bg-[#1E4E45] text-white font-medium rounded-[3px] cursor-pointer disabled:opacity-60"
              >
                {testingMl ? 'Testing...' : 'Test & Connect Backend'}
              </button>
              {mlApiUrl && (
                <button
                  type="button"
                  onClick={handleRefreshPredictions}
                  disabled={testingMl}
                  className="inline-flex items-center gap-1 px-3 py-2 bg-white border border-[#CED4CC] hover:bg-[#F5F6F3] text-[#252D2A] font-medium rounded-[3px] cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Rescore Wards
                </button>
              )}
              {mlApiUrl && (
                <button
                  type="button"
                  onClick={handleTestColabSample}
                  disabled={testingMl}
                  className="px-3 py-2 bg-[#FBF4E7] border border-[#E6CF9F] hover:bg-[#F6EBD3] text-[#6D4910] font-medium rounded-[3px] cursor-pointer"
                >
                  Load Colab /sample-data
                </button>
              )}
            </div>
            <div className="text-[11px] text-[#5A6560] font-mono mt-1">
              Calls GET{' '}
              {(normalizeApiBaseUrl(urlDraft) || mlApiUrl || DEFAULT_ML_API_URL)}/health · POST{' '}
              {(normalizeApiBaseUrl(urlDraft) || mlApiUrl || DEFAULT_ML_API_URL)}/predict
            </div>
          </div>

          {(mlFeedback || mlError) && (
            <div
              className={`p-2.5 rounded-[3px] border text-xs ${
                mlFeedback?.ok && !mlError
                  ? 'bg-[#EEF4F2] border-[#BED9D3] text-[#173C35]'
                  : 'bg-[#FBECEB] border-[#E8BFBC] text-[#A23530]'
              }`}
            >
              {mlError || mlFeedback?.message}
            </div>
          )}
        </form>

        {mlHealth && (
          <div className="p-3 bg-[#FAFBF9] border border-[#E4E8E2] rounded-[3px] text-xs space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold text-[#252D2A] flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#267A70]" />
                Server Health &amp; Artifacts (<code className="font-mono">GET {mlApiUrl}/health</code>)
              </div>
              <span className="font-mono text-[11px] text-[#173C35]">
                status: {mlHealth.status} · models_loaded: {String(mlHealth.models_loaded)}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-[11px]">
              <div>
                classifier:{' '}
                <strong
                  className={
                    mlHealth.artifacts?.classifier ? 'text-[#1E7E48]' : 'text-[#A23530]'
                  }
                >
                  {mlHealth.artifacts?.classifier
                    ? mlHealth.artifact_reporting === 'models_loaded_flag'
                      ? `${mlHealth.classifier_type || 'XGBClassifier'} (Loaded)`
                      : mlHealth.classifier_type || 'Loaded'
                    : 'MISSING'}
                </strong>
              </div>
              <div>
                regressor:{' '}
                <strong
                  className={
                    mlHealth.artifacts?.regressor ? 'text-[#1E7E48]' : 'text-[#A23530]'
                  }
                >
                  {mlHealth.artifacts?.regressor
                    ? mlHealth.artifact_reporting === 'models_loaded_flag'
                      ? `${mlHealth.regressor_type || 'RandomForest'} (Loaded)`
                      : mlHealth.regressor_type || 'Loaded'
                    : 'MISSING'}
                </strong>
              </div>
              <div>
                scaler:{' '}
                <strong
                  className={mlHealth.artifacts?.scaler ? 'text-[#1E7E48]' : 'text-[#A23530]'}
                >
                  {mlHealth.artifacts?.scaler ? 'Loaded' : 'MISSING'}
                </strong>
              </div>
              <div>
                label_encoder:{' '}
                <strong
                  className={
                    mlHealth.artifacts?.label_encoder ? 'text-[#1E7E48]' : 'text-[#A23530]'
                  }
                >
                  {mlHealth.artifacts?.label_encoder ? 'Loaded' : 'MISSING'}
                </strong>
              </div>
            </div>
            <div className="text-[11px] text-[#5A6560] font-mono">
              Features:{' '}
              {mlHealth.expected_features?.length
                ? mlHealth.expected_features.join(', ')
                : 'Default 10 model features'}
              {mlHealth.artifact_reporting === 'models_loaded_flag'
                ? ' · Artifacts verified via GET /health models_loaded=true'
                : ` · Colab sample rows: ${mlHealth.sample_rows_available ?? 0}`}
            </div>
          </div>
        )}

        <div className="p-3 bg-[#FAFBF9] border border-[#E4E8E2] rounded-[3px] text-xs space-y-1.5 text-[#5A6560]">
          <div className="font-semibold text-[#252D2A]">Backend Deployment Quick-Start</div>
          <ol className="list-decimal pl-4 space-y-1">
            <li>
              Copy your 5 Colab files (<code className="font-mono">healthshield_classifier.pkl</code>,{' '}
              <code className="font-mono">healthshield_regressor.pkl</code>,{' '}
              <code className="font-mono">healthshield_scaler.pkl</code>,{' '}
              <code className="font-mono">healthshield_label_encoder.pkl</code>,{' '}
              <code className="font-mono">healthshield_sample_data.csv</code>) into{' '}
              <code className="font-mono">ml_backend/</code>.
            </li>
            <li>
              Deploy <code className="font-mono">ml_backend/</code> via Cloud Run, Render, or run{' '}
              <code className="font-mono">uvicorn main:app --host 0.0.0.0 --port 8000</code> locally.
            </li>
            <li>
              Set <code className="font-mono">VITE_ML_API_URL</code> in environment config or paste
              your public HTTPS endpoint above and click <strong>Test &amp; Connect Backend</strong>.
            </li>
          </ol>
        </div>
      </section>

      {/* Authentication & Cloud Firestore Integration */}
      <section className="bg-white border border-[#DDE2DC] rounded-[4px] p-5 space-y-4">
        <div className="flex items-start justify-between gap-4 border-b border-[#ECEFE9] pb-3">
          <div>
            <h2 className="text-base font-semibold text-[#252D2A]">
              Authentication & Cloud Firestore Backend
            </h2>
            <p className="text-xs text-[#5A6560] mt-0.5">
              Firebase Authentication (Google Sign-In) and Cloud Firestore with role-based security
              rules.
            </p>
          </div>
          <span className="px-2 py-0.5 text-[11px] font-mono bg-[#FAFBF9] border border-[#DDE2DC] rounded-[2px]">
            {backendMode === 'firestore' ? 'FIRESTORE CONNECTED' : 'LOCAL DEMO PERSISTENCE'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="p-3 bg-[#FAFBF9] border border-[#E4E8E2] rounded-[3px]">
            <div className="text-[#5A6560]">Firebase Project / Database</div>
            <div className="font-mono text-[#252D2A] mt-0.5 truncate">{firebaseProjectId}</div>
            <div className="font-mono text-[11px] text-[#5A6560] truncate">
              DB: {firestoreDatabaseId}
            </div>
          </div>
          <div className="p-3 bg-[#FAFBF9] border border-[#E4E8E2] rounded-[3px]">
            <div className="text-[#5A6560]">Connection Status</div>
            <div className="text-[#252D2A] font-medium mt-0.5">{firestoreStatus}</div>
            {isSyncing && <div className="text-[#267A70] mt-0.5">Synchronizing collections...</div>}
          </div>
        </div>

        {authError && (
          <div className="p-3 bg-[#FBECEB] border border-[#E8BFBC] rounded-[3px] text-xs text-[#A23530]">
            {authError}
          </div>
        )}

        {currentUser ? (
          <div className="p-4 bg-[#EEF4F2] border border-[#BED9D3] rounded-[3px] flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="space-y-0.5">
              <div className="font-semibold text-[#173C35]">
                Signed in as {userProfile?.displayName || currentUser.displayName}
              </div>
              <div className="font-mono text-[#267A70]">
                Role: {userProfile?.role === 'administrator' ? 'Administrator' : 'Health Officer'} ·{' '}
                {userProfile?.department}
              </div>
            </div>
            <button
              type="button"
              onClick={signOutUser}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[#BED9D3] hover:bg-[#FAFBF9] text-[#173C35] font-medium rounded-[3px] cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        ) : (
          <div className="p-4 bg-[#FAFBF9] border border-[#DDE2DC] rounded-[3px] flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="max-w-lg text-[#5A6560]">
              Currently operating in persistent browser Demo Mode. Sign in with Google to activate
              your authenticated Health Officer workspace in Cloud Firestore.
            </div>
            <button
              type="button"
              onClick={signInWithGoogle}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#173C35] hover:bg-[#1E4E45] text-white font-medium rounded-[3px] cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              Sign In with Google
            </button>
          </div>
        )}
      </section>

      {/* Anomaly Engine Threshold Configuration */}
      <section className="bg-white border border-[#DDE2DC] rounded-[4px] p-5 space-y-4">
        <div className="border-b border-[#ECEFE9] pb-3">
          <h2 className="text-base font-semibold text-[#252D2A]">
            Surveillance Thresholds & Duplicate Safeguards
          </h2>
          <p className="text-xs text-[#5A6560] mt-0.5">
            Configure score boundaries for Watch, Elevated, and High Priority alerts and duplicate
            submission protection.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div>
            <label className="block font-medium text-[#252D2A] mb-1">Watch Threshold</label>
            <input
              type="number"
              min={15}
              max={49}
              value={config.watchThreshold}
              onChange={(e) =>
                updateRiskConfig({ ...config, watchThreshold: Number(e.target.value) })
              }
              className="w-full px-3 py-1.5 border border-[#CED4CC] rounded-[3px] font-mono"
            />
          </div>
          <div>
            <label className="block font-medium text-[#252D2A] mb-1">
              Elevated Alert Threshold
            </label>
            <input
              type="number"
              min={40}
              max={74}
              value={config.elevatedThreshold}
              onChange={(e) =>
                updateRiskConfig({ ...config, elevatedThreshold: Number(e.target.value) })
              }
              className="w-full px-3 py-1.5 border border-[#CED4CC] rounded-[3px] font-mono"
            />
          </div>
          <div>
            <label className="block font-medium text-[#252D2A] mb-1">
              High Priority Threshold
            </label>
            <input
              type="number"
              min={65}
              max={95}
              value={config.highPriorityThreshold}
              onChange={(e) =>
                updateRiskConfig({ ...config, highPriorityThreshold: Number(e.target.value) })
              }
              className="w-full px-3 py-1.5 border border-[#CED4CC] rounded-[3px] font-mono"
            />
          </div>
          <div>
            <label className="block font-medium text-[#252D2A] mb-1">
              Duplicate Cooldown (mins)
            </label>
            <input
              type="number"
              min={1}
              max={60}
              value={config.duplicateCooldownMinutes}
              onChange={(e) =>
                updateRiskConfig({ ...config, duplicateCooldownMinutes: Number(e.target.value) })
              }
              className="w-full px-3 py-1.5 border border-[#CED4CC] rounded-[3px] font-mono"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#ECEFE9]">
          <button
            type="button"
            onClick={() => updateRiskConfig(DEFAULT_RISK_CONFIG)}
            className="px-3 py-1.5 text-xs bg-white border border-[#CED4CC] hover:bg-[#F5F6F3] rounded-[3px] cursor-pointer"
          >
            Restore Default Thresholds
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs bg-[#FBECEB] border border-[#E8BFBC] text-[#A23530] hover:bg-[#F7DFDD] font-medium rounded-[3px] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Indore Demonstration Dataset
          </button>
        </div>

        {resetFeedback && (
          <div className="p-2.5 bg-[#EEF4F2] border border-[#BED9D3] rounded-[3px] text-xs text-[#173C35]">
            {resetFeedback}
          </div>
        )}
      </section>

      {/* Data Privacy & Ethics Governance */}
      <section className="bg-white border border-[#DDE2DC] rounded-[4px] p-5 space-y-2 text-xs">
        <div className="flex items-center gap-2 font-semibold text-sm text-[#252D2A]">
          <Shield className="w-4 h-4 text-[#267A70]" />
          Public-Health Data Governance & Anonymity Safeguards
        </div>
        <ul className="list-disc pl-5 space-y-1 text-[#5A6560]">
          <li>
            Community symptom submissions do not collect names, phone numbers, or street house
            numbers; automated input validation rejects accidental PII patterns.
          </li>
          <li>
            Authenticated officer PII (email) is isolated in private Firestore subcollections
            (`/users/&#123;uid&#125;/private/info`) separate from surveillance records.
          </li>
          <li>
            All demonstration baselines, ward counts, and Colab synthetic rows are explicitly tagged
            as simulated demonstration data and serve as early-warning investigation prioritisation
            only, never clinical diagnosis.
          </li>
        </ul>
      </section>
    </div>
  );
};
