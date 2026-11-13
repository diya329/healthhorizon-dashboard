import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Cpu, Database, Play, RefreshCw, RotateCcw, Upload, X } from 'lucide-react';
import { useHealthShield } from '../context/HealthShieldContext';
import { DEFAULT_RISK_CONFIG } from '../data/indoreSeed';
import { extractWardMlFeatures } from '../services/mlPredictionService';
import { HorizontalBarChart } from '../components/SurveillanceCharts';
import { RiskBadge } from '../components/StatusBadge';
import { MlFeaturePayload } from '../types/healthshield';

export const RiskIntelligencePage: React.FC = () => {
  const navigate = useNavigate();
  const {
    assessments,
    reports,
    environmental,
    weather,
    config,
    updateRiskConfig,
    setSelectedNeighbourhoodId,
    mlApiUrl,
    mlStatus,
    mlError,
    mlHealth,
    lastMlSyncAt,
    refreshMlPredictions,
    runSingleMlPrediction,
    colabSampleRows,
    colabDemoActive,
    loadColabSampleFromBackend,
    importColabSampleCsv,
    clearColabDemo,
  } = useHealthShield();

  const [focusedId, setFocusedId] = useState<string>(assessments[0]?.neighbourhood.id ?? '');

  const focused =
    assessments.find((a) => a.neighbourhood.id === focusedId) ?? assessments[0] ?? null;

  const [mlDraft, setMlDraft] = useState<MlFeaturePayload | null>(null);
  const [predictingSingle, setPredictingSingle] = useState(false);
  const [singleFeedback, setSingleFeedback] = useState<{ ok: boolean; message: string } | null>(
    null
  );
  const [colabFeedback, setColabFeedback] = useState<string | null>(null);

  // Sync the 11-feature ML input form whenever focused ward changes
  useEffect(() => {
    if (!focused) return;
    const matchedColab = colabDemoActive
      ? colabSampleRows.find((r) => r.neighbourhood_id === focused.neighbourhood.id) ?? null
      : null;
    setMlDraft(
      extractWardMlFeatures(
        focused.neighbourhood,
        reports,
        environmental,
        weather,
        matchedColab
      )
    );
    setSingleFeedback(null);
  }, [colabDemoActive, colabSampleRows, environmental, focused?.neighbourhood.id, reports, weather]);

  const weightSum =
    config.communityWeight +
    config.environmentalWeight +
    config.historicalWeight +
    config.healthcareWeight;

  const riskDistribution = useMemo(() => {
    const order: Array<{
      label: 'High priority' | 'Elevated' | 'Watch' | 'Normal';
      color: string;
    }> = [
      { label: 'High priority', color: '#C94B45' },
      { label: 'Elevated', color: '#C18A32' },
      { label: 'Watch', color: '#4A6B82' },
      { label: 'Normal', color: '#267A70' },
    ];
    return order.map((item) => {
      const count = assessments.filter((a) => a.classification === item.label).length;
      return {
        label: item.label,
        value: count,
        secondaryLabel: `${count} ward(s)`,
        color: item.color,
      };
    });
  }, [assessments]);

  const handleRunSinglePrediction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mlDraft) return;
    setPredictingSingle(true);
    setSingleFeedback(null);
    const res = await runSingleMlPrediction(mlDraft);
    setSingleFeedback({ ok: res.ok, message: res.message });
    setPredictingSingle(false);
  };

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = await importColabSampleCsv(text);
    setColabFeedback(res.message);
    e.target.value = '';
  };

  const handleLoadBackendSample = async () => {
    const res = await loadColabSampleFromBackend();
    setColabFeedback(res.message);
  };

  return (
    <div className="space-y-6">
      {/* FastAPI ML Model Integration & Status Banner */}
      <section className="bg-white border border-[#DDE2DC] rounded-[4px] p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <Cpu className="w-4 h-4 text-[#267A70]" />
              <h2 className="text-base font-semibold text-[#252D2A]">
                Trained ML Inference Engine (XGBoost Classifier + Random Forest Regressor)
              </h2>
              <span
                className={`px-2 py-0.5 text-[11px] font-mono border rounded-[2px] ${
                  mlStatus === 'connected'
                    ? 'bg-[#EEF4F2] text-[#1F635B] border-[#BED9D3]'
                    : mlStatus === 'unavailable'
                      ? 'bg-[#FBECEB] text-[#A23530] border-[#E8BFBC]'
                      : 'bg-[#F5F6F3] text-[#5A6560] border-[#DDE2DC]'
                }`}
              >
                {mlStatus === 'connected'
                  ? 'FASTAPI ML CONNECTED'
                  : mlStatus === 'connecting'
                    ? 'CONNECTING TO FASTAPI...'
                    : mlStatus === 'unavailable'
                      ? 'ML API UNAVAILABLE'
                      : 'ML URL NOT CONFIGURED'}
              </span>
            </div>
            <p className="text-xs text-[#5A6560] leading-relaxed">
              HealthHorizon sends 11 neighbourhood environmental and symptom features to your Python
              FastAPI service loading <code className="font-mono">healthshield_classifier.pkl</code>
              , <code className="font-mono">healthshield_regressor.pkl</code>,{' '}
              <code className="font-mono">healthshield_scaler.pkl</code>, and{' '}
              <code className="font-mono">healthshield_label_encoder.pkl</code>. Outputs provide
              early-warning investigation prioritisation, not clinical diagnosis.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => refreshMlPredictions()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#173C35] hover:bg-[#1E4E45] text-white rounded-[3px] cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Run Batch ML Prediction
            </button>
            <button
              type="button"
              onClick={() => navigate('/settings')}
              className="px-3 py-1.5 text-xs font-medium bg-white border border-[#CED4CC] hover:bg-[#F5F6F3] text-[#252D2A] rounded-[3px] cursor-pointer"
            >
              Configure Backend URL
            </button>
          </div>
        </div>

        {(mlStatus === 'unavailable' || mlStatus === 'unconfigured') && mlError && (
          <div className="p-3 bg-[#FBECEB] border border-[#E8BFBC] rounded-[3px] text-xs text-[#A23530] flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <strong>Prediction API Unavailable — No Fabricated ML Predictions Shown:</strong>{' '}
              {mlError}{' '}
              {!mlApiUrl && (
                <span>
                  Set <code className="font-mono">VITE_ML_API_URL</code> or configure your FastAPI
                  URL in Settings.
                </span>
              )}
            </div>
          </div>
        )}

        {mlStatus === 'connected' && mlHealth && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-1">
            <div className="p-2.5 bg-[#FAFBF9] border border-[#E4E8E2] rounded-[3px]">
              <div className="text-[#5A6560]">Classifier Artifact</div>
              <div className="font-mono font-semibold text-[#173C35] mt-0.5">
                {mlHealth.classifier_type || 'Loaded (.pkl)'}
              </div>
            </div>
            <div className="p-2.5 bg-[#FAFBF9] border border-[#E4E8E2] rounded-[3px]">
              <div className="text-[#5A6560]">Regressor Artifact</div>
              <div className="font-mono font-semibold text-[#173C35] mt-0.5">
                {mlHealth.regressor_type || 'Loaded (.pkl)'}
              </div>
            </div>
            <div className="p-2.5 bg-[#FAFBF9] border border-[#E4E8E2] rounded-[3px]">
              <div className="text-[#5A6560]">Server /health Status</div>
              <div className="font-mono text-[#252D2A] mt-0.5 truncate">
                {mlHealth.classes?.length
                  ? mlHealth.classes.join(', ')
                  : `${mlHealth.status} (models_loaded: ${String(mlHealth.models_loaded)})`}
              </div>
            </div>
            <div className="p-2.5 bg-[#FAFBF9] border border-[#E4E8E2] rounded-[3px]">
              <div className="text-[#5A6560]">Last Inference Sync</div>
              <div className="font-mono text-[#252D2A] mt-0.5">
                {lastMlSyncAt ? new Date(lastMlSyncAt).toLocaleTimeString('en-IN') : 'Ready'}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Colab Synthetic Demonstration Dataset Controls */}
      <section className="bg-white border border-[#DDE2DC] rounded-[4px] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <Database className="w-4 h-4 text-[#C18A32]" />
              <h3 className="text-sm font-semibold text-[#252D2A]">
                Hackathon Demonstration Mode (Colab Synthetic Dataset)
              </h3>
              {colabDemoActive && (
                <span className="px-2 py-0.5 text-[11px] font-mono bg-[#FBF4E7] text-[#8F6118] border border-[#E6CF9F] rounded-[2px]">
                  SYNTHETIC COLAB DEMO DATA ({colabSampleRows.length} rows)
                </span>
              )}
            </div>
            <p className="text-xs text-[#5A6560] mt-0.5">
              Load rows from <code className="font-mono">healthshield_sample_data.csv</code> via the
              FastAPI <code className="font-mono">/sample-data</code> endpoint or upload your Colab
              CSV directly to run live predictions across monitored wards.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={handleLoadBackendSample}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[#CED4CC] hover:bg-[#F5F6F3] text-[#252D2A] font-medium rounded-[3px] cursor-pointer"
            >
              Load from /sample-data
            </button>
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#FBF4E7] border border-[#E6CF9F] hover:bg-[#F6EBD3] text-[#6D4910] font-medium rounded-[3px] cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              Upload Colab CSV
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleCsvUpload}
                className="hidden"
              />
            </label>
            {colabDemoActive && (
              <button
                type="button"
                onClick={() => {
                  clearColabDemo();
                  setColabFeedback('Cleared Colab synthetic demo dataset; restored live Indore ward telemetry.');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#FBECEB] border border-[#E8BFBC] text-[#A23530] font-medium rounded-[3px] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Exit Demo Dataset
              </button>
            )}
          </div>
        </div>

        {colabFeedback && (
          <div className="p-2.5 bg-[#FAFBF9] border border-[#DDE2DC] rounded-[3px] text-xs text-[#252D2A]">
            {colabFeedback}
          </div>
        )}

        {colabDemoActive && colabSampleRows.length > 0 && (
          <div className="overflow-x-auto border border-[#E4E8E2] rounded-[3px]">
            <table className="w-full text-left border-collapse text-[11px]">
              <thead>
                <tr className="bg-[#FAFBF9] border-b border-[#DDE2DC] text-[#5A6560]">
                  <th className="py-1.5 px-2.5 font-medium">Demo Tag</th>
                  <th className="py-1.5 px-2 font-medium">Row / Ward ID</th>
                  <th className="py-1.5 px-2 font-medium text-right">Temp °C</th>
                  <th className="py-1.5 px-2 font-medium text-right">Rain mm</th>
                  <th className="py-1.5 px-2 font-medium text-right">Mosquito</th>
                  <th className="py-1.5 px-2 font-medium text-right">Fever</th>
                  <th className="py-1.5 px-2 font-medium text-right">Diarrhoea</th>
                  <th className="py-1.5 px-2 font-medium text-right">Vomiting</th>
                  <th className="py-1.5 px-2.5 font-medium text-right">Load Into Predictor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEFE9]">
                {colabSampleRows.slice(0, 6).map((row) => (
                  <tr key={row.row_index} className="hover:bg-[#FAFBF9]">
                    <td className="py-1.5 px-2.5 font-mono text-[#8F6118]">SYNTHETIC DEMO</td>
                    <td className="py-1.5 px-2 font-mono text-[#252D2A]">{row.neighbourhood_id}</td>
                    <td className="py-1.5 px-2 text-right font-mono">{row.temperature}</td>
                    <td className="py-1.5 px-2 text-right font-mono">{row.rainfall}</td>
                    <td className="py-1.5 px-2 text-right font-mono">
                      {row.mosquito_activity_index}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono">{row.fever_cases}</td>
                    <td className="py-1.5 px-2 text-right font-mono">{row.diarrhoea_cases}</td>
                    <td className="py-1.5 px-2 text-right font-mono">{row.vomiting_cases}</td>
                    <td className="py-1.5 px-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setMlDraft({
                            ...row,
                            neighbourhood_id: focused?.neighbourhood.id ?? row.neighbourhood_id,
                          });
                          setSingleFeedback({
                            ok: true,
                            message: `Loaded synthetic Colab row #${row.row_index + 1} into the live prediction tester below.`,
                          });
                        }}
                        className="text-[#267A70] font-medium hover:underline cursor-pointer"
                      >
                        Load Features
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Split View: Ward Ranking + Risk Distribution & Live ML Predictor */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white border border-[#DDE2DC] rounded-[4px] p-4">
            <h3 className="text-sm font-semibold text-[#252D2A] mb-1">
              Risk Category Distribution
            </h3>
            <div className="text-xs text-[#5A6560] mb-3">
              {mlStatus === 'connected'
                ? 'Live ward distribution from XGBoost + Random Forest models'
                : 'Rule-based baseline distribution (ML API not connected)'}
            </div>
            <HorizontalBarChart items={riskDistribution} unit=" wards" />
          </div>

          <div className="bg-white border border-[#DDE2DC] rounded-[4px] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#DDE2DC] text-sm font-semibold text-[#252D2A]">
              Ward Scores (0–100)
            </div>
            <div className="divide-y divide-[#ECEFE9]">
              {assessments.map((a) => {
                const active = focused?.neighbourhood.id === a.neighbourhood.id;
                return (
                  <button
                    type="button"
                    key={a.neighbourhood.id}
                    onClick={() => setFocusedId(a.neighbourhood.id)}
                    className={`w-full px-4 py-3 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                      active ? 'bg-[#EEF4F2]' : 'hover:bg-[#FAFBF9]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#252D2A] truncate">
                        {a.neighbourhood.name}
                      </div>
                      <div className="text-[11px] font-mono text-[#5A6560]">
                        {a.assessmentSource === 'ml-model' ? 'ML Model' : 'Rule Baseline'} ·{' '}
                        {a.metrics.baselineDeltaPct >= 0 ? '+' : ''}
                        {a.metrics.baselineDeltaPct}% vs baseline
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0">
                      <span className="font-mono text-sm font-semibold text-[#252D2A]">
                        {a.riskScore}
                      </span>
                      <RiskBadge classification={a.classification} />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {focused && (
          <div className="lg:col-span-7 space-y-5">
            {/* Ward Assessment & ML Output Card */}
            <div className="bg-white border border-[#DDE2DC] rounded-[4px] p-5 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#ECEFE9]">
                <div>
                  <div className="text-xs font-mono text-[#5A6560]">
                    {focused.neighbourhood.wardCode} · {focused.neighbourhood.zone}
                  </div>
                  <h3 className="text-lg font-semibold text-[#252D2A] mt-0.5">
                    {focused.neighbourhood.name} — Risk & ML Intelligence
                  </h3>
                </div>
                <div className="text-right">
                  <div className="flex items-center justify-end gap-2">
                    <span className="text-2xl font-mono font-semibold text-[#252D2A]">
                      {focused.riskScore}/100
                    </span>
                    <RiskBadge classification={focused.classification} />
                  </div>
                  <div className="text-xs font-mono text-[#5A6560] mt-1">
                    {focused.assessmentSource === 'ml-model'
                      ? 'Source: FastAPI ML Prediction'
                      : `Rule Baseline (${focused.confidence} confidence)`}
                  </div>
                </div>
              </div>

              {/* Actual Model-Generated Prediction Block (when available) or Explicit Error Notice */}
              {focused.mlPrediction ? (
                <div className="p-4 bg-[#EEF4F2] border border-[#BED9D3] rounded-[3px] text-xs space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[#173C35] text-sm">
                      Trained ML Prediction Output ({focused.mlPrediction.model_metadata?.classifier_model ?? 'XGBClassifier'}{' '}
                      + {focused.mlPrediction.model_metadata?.regressor_model ?? 'RandomForestRegressor'})
                    </span>
                    <div className="flex items-center gap-2 font-mono text-[11px] text-[#173C35]">
                      {focused.mlPrediction.prediction_source && (
                        <span className="px-1.5 py-0.5 bg-white border border-[#C5DAD5] rounded-[2px]">
                          {focused.mlPrediction.prediction_source}
                        </span>
                      )}
                      {focused.mlPrediction.data_type && (
                        <span className="px-1.5 py-0.5 bg-[#FBF4E7] text-[#8F6118] border border-[#E6CF9F] rounded-[2px]">
                          {focused.mlPrediction.data_type}
                        </span>
                      )}
                      <span>
                        {new Date(
                          focused.mlPrediction.model_metadata?.predicted_at ?? Date.now()
                        ).toLocaleTimeString('en-IN')}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div className="p-2.5 bg-white border border-[#C5DAD5] rounded-[3px]">
                      <div className="text-[#5A6560]">Predicted Category</div>
                      <div className="font-semibold text-[#173C35] text-sm mt-0.5">
                        {focused.mlPrediction.predicted_risk_category}
                      </div>
                    </div>
                    <div className="p-2.5 bg-white border border-[#C5DAD5] rounded-[3px]">
                      <div className="text-[#5A6560]">Predicted Risk Score</div>
                      <div className="font-mono font-semibold text-[#173C35] text-sm mt-0.5">
                        {focused.mlPrediction.predicted_risk_score.toFixed(1)} / 100
                      </div>
                    </div>
                    <div className="p-2.5 bg-white border border-[#C5DAD5] rounded-[3px]">
                      <div className="text-[#5A6560]">Investigation Priority</div>
                      <div className="font-semibold text-[#252D2A] mt-0.5">
                        {focused.mlPrediction.investigation_priority}
                      </div>
                    </div>
                  </div>

                  <div className="p-2.5 bg-white border border-[#C5DAD5] rounded-[3px]">
                    <div className="font-semibold text-[#252D2A]">
                      ML Recommended Preventive Action
                    </div>
                    <p className="text-[#252D2A] mt-0.5">
                      {focused.mlPrediction.recommended_preventive_action}
                    </p>
                  </div>

                  {Object.keys(focused.mlPrediction.class_probabilities).length > 0 && (
                    <div className="space-y-1">
                      <div className="font-semibold text-[#173C35]">
                        XGBoost Class Probability Distribution
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {Object.entries(focused.mlPrediction.class_probabilities).map(
                          ([cls, prob]) => (
                            <div
                              key={cls}
                              className="px-2 py-1 bg-white border border-[#C5DAD5] rounded-[2px] flex justify-between font-mono text-[11px]"
                            >
                              <span className="truncate">{cls}</span>
                              <strong>{(prob * 100).toFixed(1)}%</strong>
                            </div>
                          )
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-3.5 bg-[#FAFBF9] border border-[#DDE2DC] rounded-[3px] text-xs text-[#5A6560]">
                  <strong>ML Model Output Unavailable:</strong>{' '}
                  {mlError ||
                    'Connect your deployed Python FastAPI backend in Settings to compute XGBoost & Random Forest predictions for this neighbourhood.'}
                </div>
              )}

              {/* Live 11-Feature Inference Tester (POST /predict) */}
              {mlDraft && (
                <form
                  onSubmit={handleRunSinglePrediction}
                  className="p-4 bg-[#FAFBF9] border border-[#DDE2DC] rounded-[3px] space-y-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-[#252D2A]">
                        11-Feature ML Prediction Request (<code className="font-mono">POST /predict</code>)
                      </div>
                      <div className="text-[11px] text-[#5A6560]">
                        Adjust parameters or test synthetic values directly against your trained .pkl
                        models
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={predictingSingle}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#267A70] hover:bg-[#1F655D] text-white font-medium rounded-[3px] cursor-pointer disabled:opacity-60"
                    >
                      <Play className="w-3.5 h-3.5" />
                      {predictingSingle ? 'Running Inference...' : 'Run ML Prediction'}
                    </button>
                  </div>

                  {singleFeedback && (
                    <div
                      className={`p-2 rounded-[3px] border ${
                        singleFeedback.ok
                          ? 'bg-[#EEF4F2] border-[#BED9D3] text-[#173C35]'
                          : 'bg-[#FBECEB] border-[#E8BFBC] text-[#A23530]'
                      }`}
                    >
                      {singleFeedback.message}
                    </div>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {(
                      [
                        { key: 'temperature', label: 'Temperature (°C)', step: '0.1' },
                        { key: 'rainfall', label: 'Rainfall (mm)', step: '0.1' },
                        { key: 'humidity', label: 'Humidity (%)', step: '1' },
                        {
                          key: 'water_supply_interruptions',
                          label: 'Water Interruptions',
                          step: '1',
                        },
                        {
                          key: 'mosquito_activity_index',
                          label: 'Mosquito Index (0-10)',
                          step: '0.1',
                        },
                        { key: 'fever_cases', label: 'Fever Cases', step: '1' },
                        { key: 'diarrhoea_cases', label: 'Diarrhoea Cases', step: '1' },
                        { key: 'vomiting_cases', label: 'Vomiting Cases', step: '1' },
                        { key: 'population_density', label: 'Pop. Density (/km²)', step: '100' },
                        {
                          key: 'historical_avg_fever_cases',
                          label: 'Hist. Avg Fever',
                          step: '0.1',
                        },
                      ] as const
                    ).map((f) => (
                      <div key={f.key}>
                        <label className="block text-[11px] text-[#5A6560] mb-0.5">{f.label}</label>
                        <input
                          type="number"
                          step={f.step}
                          value={mlDraft[f.key]}
                          onChange={(e) =>
                            setMlDraft((prev) =>
                              prev ? { ...prev, [f.key]: Number(e.target.value) } : prev
                            )
                          }
                          className="w-full px-2 py-1 bg-white border border-[#CED4CC] rounded-[3px] font-mono text-xs"
                        />
                      </div>
                    ))}
                    <div className="col-span-2">
                      <label className="block text-[11px] text-[#5A6560] mb-0.5">
                        Neighbourhood ID
                      </label>
                      <input
                        type="text"
                        value={mlDraft.neighbourhood_id}
                        readOnly
                        className="w-full px-2 py-1 bg-[#F0F2EE] border border-[#CED4CC] rounded-[3px] font-mono text-xs text-[#5A6560]"
                      />
                    </div>
                  </div>
                </form>
              )}

              {/* Plain-language Engine Explanation */}
              <div className="p-3.5 bg-[#FAFBF9] border border-[#DDE2DC] rounded-[3px] text-xs space-y-1">
                <div className="font-semibold text-[#252D2A]">
                  Explanation (Early-Warning Triage — Verification Required)
                </div>
                <p className="text-[#252D2A] leading-relaxed">{focused.explanation}</p>
              </div>

              {/* Contributing Signals / Model Factors */}
              <div>
                <div className="text-xs font-semibold text-[#252D2A] mb-2">
                  Contributing Factors & Signals
                </div>
                <ul className="space-y-1.5 text-xs">
                  {focused.contributingSignals.map((sig, idx) => (
                    <li
                      key={idx}
                      className="px-3 py-2 bg-[#F5F6F3] border border-[#E4E8E2] rounded-[3px] text-[#252D2A]"
                    >
                      {sig}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="pt-2 border-t border-[#ECEFE9] flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedNeighbourhoodId(focused.neighbourhood.id);
                    navigate('/map');
                  }}
                  className="px-3 py-1.5 text-xs font-medium bg-[#173C35] text-white rounded-[3px] cursor-pointer"
                >
                  Inspect {focused.neighbourhood.name} on Map
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/alerts')}
                  className="px-3 py-1.5 text-xs font-medium bg-white border border-[#CED4CC] text-[#252D2A] rounded-[3px] cursor-pointer"
                >
                  Open Alerts & Investigations
                </button>
              </div>
            </div>

            {/* Baseline Rule Weights Configuration (Preserved Existing Engine) */}
            <section className="bg-white border border-[#DDE2DC] rounded-[4px] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-[#252D2A]">
                    Baseline Rule-Engine Weights (Fallback & Benchmark)
                  </h3>
                  <span
                    className={`font-mono text-xs ${
                      weightSum === 100 ? 'text-[#267A70]' : 'text-[#C18A32]'
                    }`}
                  >
                    Total Weight: {weightSum} pts (recommended 100)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => updateRiskConfig(DEFAULT_RISK_CONFIG)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium bg-white border border-[#CED4CC] hover:bg-[#F5F6F3] text-[#252D2A] rounded-[3px] cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset Default Weights
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-2.5 bg-[#FAFBF9] border border-[#E4E8E2] rounded-[3px]">
                  <div className="flex justify-between font-medium">
                    <span>Community</span>
                    <span className="font-mono">{config.communityWeight}</span>
                  </div>
                  <input
                    type="range"
                    min={15}
                    max={60}
                    value={config.communityWeight}
                    onChange={(e) =>
                      updateRiskConfig({ ...config, communityWeight: Number(e.target.value) })
                    }
                    className="w-full mt-1.5 accent-[#267A70]"
                  />
                </div>
                <div className="p-2.5 bg-[#FAFBF9] border border-[#E4E8E2] rounded-[3px]">
                  <div className="flex justify-between font-medium">
                    <span>Environmental</span>
                    <span className="font-mono">{config.environmentalWeight}</span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={45}
                    value={config.environmentalWeight}
                    onChange={(e) =>
                      updateRiskConfig({ ...config, environmentalWeight: Number(e.target.value) })
                    }
                    className="w-full mt-1.5 accent-[#267A70]"
                  />
                </div>
                <div className="p-2.5 bg-[#FAFBF9] border border-[#E4E8E2] rounded-[3px]">
                  <div className="flex justify-between font-medium">
                    <span>Historical</span>
                    <span className="font-mono">{config.historicalWeight}</span>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={30}
                    value={config.historicalWeight}
                    onChange={(e) =>
                      updateRiskConfig({ ...config, historicalWeight: Number(e.target.value) })
                    }
                    className="w-full mt-1.5 accent-[#267A70]"
                  />
                </div>
                <div className="p-2.5 bg-[#FAFBF9] border border-[#E4E8E2] rounded-[3px]">
                  <div className="flex justify-between font-medium">
                    <span>Healthcare</span>
                    <span className="font-mono">{config.healthcareWeight}</span>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={30}
                    value={config.healthcareWeight}
                    onChange={(e) =>
                      updateRiskConfig({ ...config, healthcareWeight: Number(e.target.value) })
                    }
                    className="w-full mt-1.5 accent-[#267A70]"
                  />
                </div>
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
};
