import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Bot,
  CheckCircle2,
  Cpu,
  MapPin,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useHealthShield } from '../context/HealthShieldContext';
import {
  processAiAssistantQuery,
  REQUIRED_ML_FEATURE_SPECS,
  runCustomPredictionInChat,
} from '../services/aiAssistantService';
import { extractWardMlFeatures } from '../services/mlPredictionService';
import {
  AiChatMessage,
  AiMissingInputsPrompt,
  AiPredictionCardData,
  MlFeaturePayload,
} from '../types/healthshield';

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function getCategoryStyle(category: string): {
  bg: string;
  text: string;
  border: string;
  bar: string;
} {
  const low = category.toLowerCase();
  if (low.includes('high') || low.includes('critical') || low.includes('severe')) {
    return { bg: '#FBECEB', text: '#A23530', border: '#E8BFBC', bar: '#C94B45' };
  }
  if (low.includes('elevated') || low.includes('medium') || low.includes('moderate')) {
    return { bg: '#FBF4E7', text: '#8F6118', border: '#E6CF9F', bar: '#C18A32' };
  }
  if (low.includes('watch')) {
    return { bg: '#EEF3F6', text: '#35586E', border: '#C7D6DF', bar: '#4A6B82' };
  }
  return { bg: '#EEF4F2', text: '#173C35', border: '#BED9D3', bar: '#267A70' };
}

const PredictionResultCard: React.FC<{ card: AiPredictionCardData }> = ({ card }) => {
  const { result, payload, neighbourhoodName, endpointUsed, isSimulatedData } = card;
  const style = getCategoryStyle(result.predicted_risk_category);
  const feverHigh =
    payload.historical_avg_fever_cases > 0 &&
    payload.fever_cases >= payload.historical_avg_fever_cases * 1.5;

  const inputChips = [
    { label: 'Temp', val: `${payload.temperature}°C`, highlight: payload.temperature >= 33 },
    { label: 'Rain', val: `${payload.rainfall} mm`, highlight: payload.rainfall >= 20 },
    { label: 'Humidity', val: `${payload.humidity}%`, highlight: payload.humidity >= 75 },
    {
      label: 'Water Int.',
      val: `${payload.water_supply_interruptions}`,
      highlight: payload.water_supply_interruptions >= 2,
    },
    {
      label: 'Mosquito Idx',
      val: `${payload.mosquito_activity_index}`,
      highlight: payload.mosquito_activity_index >= 6,
    },
    { label: 'Fever', val: `${payload.fever_cases}`, highlight: feverHigh },
    { label: 'Diarrhoea', val: `${payload.diarrhoea_cases}`, highlight: payload.diarrhoea_cases >= 8 },
    { label: 'Vomiting', val: `${payload.vomiting_cases}`, highlight: payload.vomiting_cases >= 5 },
    { label: 'Density', val: `${payload.population_density}/km²`, highlight: false },
    {
      label: 'Hist. Fever Avg',
      val: `${payload.historical_avg_fever_cases}`,
      highlight: false,
    },
  ];

  return (
    <div className="mt-2.5 bg-[#FAFBF9] border border-[#DDE2DC] rounded-[4px] p-3 space-y-2.5 text-xs">
      <div className="flex flex-wrap items-start justify-between gap-2 pb-2 border-b border-[#E4E8E2]">
        <div>
          <div className="font-semibold text-[#252D2A] text-[13px]">{neighbourhoodName}</div>
          <div className="font-mono text-[10px] text-[#5A6560]">
            ID: {payload.neighbourhood_id} · {endpointUsed}
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <span
            className="px-2 py-0.5 font-mono text-[11px] font-semibold border rounded-[2px]"
            style={{
              backgroundColor: style.bg,
              color: style.text,
              borderColor: style.border,
            }}
          >
            {result.predicted_risk_category}
          </span>
        </div>
      </div>

      {/* Numerical Risk Score & Bar */}
      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <span className="text-[#5A6560]">Predicted Risk Score (Random Forest)</span>
          <span className="font-mono font-bold text-sm text-[#252D2A]">
            {result.predicted_risk_score.toFixed(1)} / 100
          </span>
        </div>
        <div className="w-full h-1.5 bg-[#E4E8E2] rounded-full overflow-hidden">
          <div
            className="h-full transition-all"
            style={{
              width: `${Math.min(100, Math.max(0, result.predicted_risk_score))}%`,
              backgroundColor: style.bar,
            }}
          />
        </div>
      </div>

      {/* Investigation Priority & Recommended Action */}
      <div className="grid grid-cols-1 gap-1.5">
        <div className="p-2 bg-white border border-[#E4E8E2] rounded-[3px]">
          <div className="text-[10px] font-mono uppercase text-[#5A6560]">
            Investigation Priority
          </div>
          <div className="font-semibold text-[#252D2A] mt-0.5">{result.investigation_priority}</div>
        </div>
        <div className="p-2 bg-white border border-[#E4E8E2] rounded-[3px]">
          <div className="text-[10px] font-mono uppercase text-[#5A6560]">
            Recommended Action (FastAPI Model Output)
          </div>
          <div className="text-[#252D2A] mt-0.5 leading-relaxed">
            {result.recommended_preventive_action}
          </div>
        </div>
      </div>

      {/* Submitted Contributing Inputs */}
      <div>
        <div className="text-[10px] font-mono uppercase text-[#5A6560] mb-1">
          Submitted Features (10 numerical + ID)
        </div>
        <div className="grid grid-cols-2 gap-1 font-mono text-[10px]">
          {inputChips.map((chip) => (
            <div
              key={chip.label}
              className={`px-1.5 py-1 rounded-[2px] border flex items-center justify-between ${
                chip.highlight
                  ? 'bg-[#FBF4E7] border-[#E6CF9F] text-[#6D4910]'
                  : 'bg-white border-[#E4E8E2] text-[#252D2A]'
              }`}
            >
              <span>{chip.label}</span>
              <strong>{chip.val}</strong>
            </div>
          ))}
        </div>
      </div>

      {isSimulatedData && (
        <div className="text-[10px] font-mono text-[#8F6118] bg-[#FBF4E7] border border-[#E6CF9F] px-2 py-1 rounded-[2px]">
          SIMULATED / SYNTHETIC DEMO DATA · Early-warning investigation prioritisation only, not a confirmed outbreak.
        </div>
      )}
    </div>
  );
};

interface MissingInputsFormProps {
  prompt: AiMissingInputsPrompt;
  disabled: boolean;
  onSubmitFeatures: (promptId: string, payload: MlFeaturePayload) => void;
}

const MissingInputsCollectorCard: React.FC<MissingInputsFormProps> = ({
  prompt,
  disabled,
  onSubmitFeatures,
}) => {
  const { assessments, reports, environmental, weather, colabDemoActive, colabSampleRows } =
    useHealthShield();

  const [values, setValues] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const spec of REQUIRED_ML_FEATURE_SPECS) {
      const existing = prompt.partialValues[spec.key];
      init[spec.key] =
        existing !== undefined && existing !== null && String(existing).trim() !== ''
          ? String(existing)
          : '';
    }
    return init;
  });

  const isComplete = useMemo(() => {
    for (const spec of REQUIRED_ML_FEATURE_SPECS) {
      const v = (values[spec.key] ?? '').trim();
      if (!v) return false;
      if (spec.key !== 'neighbourhood_id' && !Number.isFinite(Number(v))) {
        return false;
      }
    }
    return true;
  }, [values]);

  const handleLoadWard = (wardId: string) => {
    if (!wardId) return;
    const idx = assessments.findIndex((a) => a.neighbourhood.id === wardId);
    if (idx === -1) return;
    const ward = assessments[idx];
    const matchedColab = colabDemoActive
      ? colabSampleRows.find((r) => r.neighbourhood_id === ward.neighbourhood.id) ?? null
      : null;
    const extracted = extractWardMlFeatures(
      ward.neighbourhood,
      reports,
      environmental,
      weather,
      matchedColab
    );
    const next: Record<string, string> = {};
    for (const spec of REQUIRED_ML_FEATURE_SPECS) {
      next[spec.key] = String(extracted[spec.key]);
    }
    setValues(next);
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isComplete || disabled || prompt.resolved) return;
    const payload: MlFeaturePayload = {
      neighbourhood_id: values.neighbourhood_id.trim(),
      temperature: Number(values.temperature),
      rainfall: Number(values.rainfall),
      humidity: Number(values.humidity),
      water_supply_interruptions: Math.round(Number(values.water_supply_interruptions)),
      mosquito_activity_index: Number(values.mosquito_activity_index),
      fever_cases: Math.round(Number(values.fever_cases)),
      diarrhoea_cases: Math.round(Number(values.diarrhoea_cases)),
      vomiting_cases: Math.round(Number(values.vomiting_cases)),
      population_density: Number(values.population_density),
      historical_avg_fever_cases: Number(values.historical_avg_fever_cases),
    };
    onSubmitFeatures(prompt.promptId, payload);
  };

  return (
    <form
      onSubmit={handleFormSubmit}
      className="mt-2.5 bg-[#FAFBF9] border border-[#DDE2DC] rounded-[4px] p-3 space-y-2.5 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-[#173C35]">
          Required Inputs for <code className="font-mono">POST /predict</code>
        </span>
        <select
          defaultValue=""
          disabled={disabled || prompt.resolved}
          onChange={(e) => handleLoadWard(e.target.value)}
          className="px-2 py-1 bg-white border border-[#CED4CC] rounded-[3px] text-[11px] text-[#252D2A]"
        >
          <option value="">Optional: Fill from Indore ward...</option>
          {assessments.map((a) => (
            <option key={a.neighbourhood.id} value={a.neighbourhood.id}>
              {a.neighbourhood.name} ({a.neighbourhood.id})
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {REQUIRED_ML_FEATURE_SPECS.map((spec) => {
          const val = values[spec.key] ?? '';
          const missing = val.trim() === '';
          return (
            <div key={spec.key} className={spec.key === 'neighbourhood_id' ? 'col-span-2' : ''}>
              <label className="flex items-center justify-between text-[10px] text-[#5A6560] mb-0.5">
                <span>
                  {spec.label} ({spec.unit})
                </span>
                {missing && <span className="text-[#C94B45] font-mono">Required</span>}
              </label>
              <input
                type={spec.key === 'neighbourhood_id' ? 'text' : 'number'}
                step={spec.step}
                value={val}
                disabled={disabled || prompt.resolved}
                placeholder={spec.key === 'neighbourhood_id' ? 'e.g. nb_khajrana or NH_01' : 'Enter value'}
                onChange={(e) =>
                  setValues((prev) => ({
                    ...prev,
                    [spec.key]: e.target.value,
                  }))
                }
                className={`w-full px-2 py-1 bg-white border rounded-[3px] font-mono text-[11px] focus:outline-none ${
                  missing ? 'border-[#E8BFBC] focus:border-[#C94B45]' : 'border-[#CED4CC] focus:border-[#267A70]'
                }`}
              />
            </div>
          );
        })}
      </div>

      <button
        type="submit"
        disabled={!isComplete || disabled || prompt.resolved}
        className="w-full py-1.5 px-3 bg-[#173C35] hover:bg-[#1E4E45] disabled:opacity-50 text-white font-medium rounded-[3px] cursor-pointer disabled:cursor-not-allowed flex items-center justify-center gap-1.5"
      >
        <Cpu className="w-3.5 h-3.5" />
        {prompt.resolved
          ? 'Submitted to POST /predict'
          : isComplete
            ? 'Run Verified ML Prediction (POST /predict)'
            : 'Complete all 11 required inputs above'}
      </button>
    </form>
  );
};

export const HealthShieldAiAssistant: React.FC = () => {
  const {
    mlApiUrl,
    mlStatus,
    assessments,
    reports,
    environmental,
    weather,
    alerts,
    selectedNeighbourhoodId,
    mlPredictions,
    colabDemoActive,
    colabSampleRows,
    aiDrawerOpen,
    setAiDrawerOpen,
    pendingAiPrompt,
    consumePendingAiPrompt,
    recordAiMlPredictions,
  } = useHealthShield();

  const [messages, setMessages] = useState<AiChatMessage[]>(() => [
    {
      id: 'welcome_msg',
      role: 'assistant',
      timestamp: new Date().toISOString(),
      kind: 'general-info',
      text: 'Welcome to HEALTHSHIELD AI – Neighbourhood Health Intelligence Assistant. Ask me to evaluate any monitored ward via your live FastAPI XGBoost & Random Forest endpoint (POST /predict), explain why an area is flagged, compare two neighbourhoods, inspect preventive recommendations, or submit custom 10-feature readings.',
    },
  ]);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [latestChatPrediction, setLatestChatPrediction] = useState<AiPredictionCardData | null>(
    null
  );

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const selectedWard = useMemo(
    () => assessments.find((a) => a.neighbourhood.id === selectedNeighbourhoodId) ?? null,
    [assessments, selectedNeighbourhoodId]
  );

  useEffect(() => {
    if (aiDrawerOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [aiDrawerOpen, isTyping, messages]);

  const sendQuery = async (rawPrompt: string) => {
    const trimmed = rawPrompt.trim();
    if (!trimmed || isTyping) return;

    const userMsg: AiChatMessage = {
      id: `usr_${Date.now()}`,
      role: 'user',
      timestamp: new Date().toISOString(),
      kind: 'general-info',
      text: trimmed,
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setIsTyping(true);

    const outcome = await processAiAssistantQuery({
      question: trimmed,
      history: nextHistory,
      mlApiUrl,
      assessments,
      reports,
      environmental,
      weather,
      alerts,
      selectedNeighbourhoodId,
      mlPredictions,
      latestChatPrediction,
      colabDemoActive,
      colabSampleRows,
    });

    if (outcome.newPredictions) {
      recordAiMlPredictions(outcome.newPredictions);
    }
    if (outcome.latestCard) {
      setLatestChatPrediction(outcome.latestCard);
    }

    setMessages((prev) => [...prev, outcome.message]);
    setIsTyping(false);
  };

  // Auto-run queued prompts triggered from the Interactive Map drawer
  useEffect(() => {
    if (aiDrawerOpen && pendingAiPrompt && !isTyping) {
      const promptText = pendingAiPrompt.prompt;
      consumePendingAiPrompt();
      sendQuery(promptText);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aiDrawerOpen, pendingAiPrompt]);

  const handleMissingFormSubmit = async (promptId: string, payload: MlFeaturePayload) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.missingInputsPrompt?.promptId === promptId
          ? {
              ...m,
              missingInputsPrompt: { ...m.missingInputsPrompt, resolved: true },
            }
          : m
      )
    );

    const userConfirmMsg: AiChatMessage = {
      id: `usr_${Date.now()}`,
      role: 'user',
      timestamp: new Date().toISOString(),
      kind: 'general-info',
      text: `Run POST /predict for ${payload.neighbourhood_id} (Temp ${payload.temperature}°C, Rain ${payload.rainfall}mm, Humidity ${payload.humidity}%, Water Int. ${payload.water_supply_interruptions}, Mosquito ${payload.mosquito_activity_index}, Fever ${payload.fever_cases}, Diarrhoea ${payload.diarrhoea_cases}, Vomiting ${payload.vomiting_cases}, Density ${payload.population_density}, Hist. Avg Fever ${payload.historical_avg_fever_cases}).`,
    };

    setMessages((prev) => [...prev, userConfirmMsg]);
    setIsTyping(true);

    const outcome = await runCustomPredictionInChat(
      payload,
      'Explain the FastAPI ML prediction for these submitted neighbourhood features and recommend preventive actions.',
      [...messages, userConfirmMsg],
      mlApiUrl,
      assessments,
      colabDemoActive
    );

    if (outcome.predictionResult) {
      recordAiMlPredictions({ [payload.neighbourhood_id]: outcome.predictionResult });
    }
    if (outcome.predictionCard) {
      setLatestChatPrediction(outcome.predictionCard);
    }
    setMessages((prev) => [...prev, outcome.message]);
    setIsTyping(false);
  };

  const quickPrompts = [
    selectedWard
      ? `What is the health risk in ${selectedWard.neighbourhood.name}?`
      : 'What is the health risk in this neighbourhood?',
    'Which neighbourhood needs immediate attention?',
    selectedWard
      ? `Why is ${selectedWard.neighbourhood.name} classified at its current risk level?`
      : 'Why is this area classified as high risk?',
    'What preventive measures should authorities take?',
    'Compare risk between Khajrana and Vijay Nagar',
    'Explain the latest prediction',
    'Predict risk with custom 10 features',
  ];

  const handleClearChat = () => {
    setLatestChatPrediction(null);
    setMessages([
      {
        id: 'welcome_reset',
        role: 'assistant',
        timestamp: new Date().toISOString(),
        kind: 'general-info',
        text: 'Conversation reset. Ask about any neighbourhood, compare wards, inspect the latest FastAPI prediction, or provide custom 10-feature values to call POST /predict.',
      },
    ]);
  };

  return (
    <>
      {/* Floating AI Assistant Trigger Button */}
      {!aiDrawerOpen && (
        <button
          type="button"
          onClick={() => setAiDrawerOpen(true)}
          aria-label="Open HEALTHSHIELD AI Assistant"
          className="fixed bottom-5 right-5 z-[1200] flex items-center gap-2.5 px-4 py-2.5 bg-[#173C35] hover:bg-[#1E4E45] text-white border border-[#267A70] rounded-[4px] shadow-lg transition-colors cursor-pointer"
        >
          <span className="relative flex h-2.5 w-2.5">
            <span
              className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                mlStatus === 'connected' ? 'bg-[#57D0C0]' : 'bg-[#E6CF9F]'
              }`}
            />
          </span>
          <Bot className="w-4 h-4 text-[#A7DFD7]" />
          <div className="text-left leading-tight">
            <div className="text-xs font-semibold tracking-wide">HEALTHSHIELD AI</div>
            <div className="text-[10px] text-[#A8C2BA] font-mono">
              Neighbourhood Intelligence
            </div>
          </div>
          <ArrowUpRight className="w-3.5 h-3.5 text-[#A8C2BA]" />
        </button>
      )}

      {/* Conversational Drawer */}
      {aiDrawerOpen && (
        <div
          className="fixed inset-y-0 right-0 z-[1300] w-full sm:w-[460px] bg-[#F5F6F3] border-l border-[#CED4CC] shadow-2xl flex flex-col"
          role="dialog"
          aria-label="HEALTHSHIELD AI – Neighbourhood Health Intelligence Assistant"
        >
          {/* Header */}
          <div className="bg-[#173C35] text-white px-4 py-3 border-b border-[#234F46] flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Bot className="w-4 h-4 text-[#67C2B6] shrink-0" />
                <h2 className="text-sm font-bold tracking-tight truncate">
                  HEALTHSHIELD AI
                </h2>
              </div>
              <div className="text-[11px] text-[#B7CEC7] truncate mt-0.5">
                Neighbourhood Health Intelligence Assistant
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleClearChat}
                title="Reset conversation"
                className="p-1.5 text-[#B7CEC7] hover:text-white hover:bg-[#1E4A41] rounded-[3px] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setAiDrawerOpen(false)}
                aria-label="Close HEALTHSHIELD AI"
                className="p-1.5 text-[#B7CEC7] hover:text-white hover:bg-[#1E4A41] rounded-[3px] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Model & Context Strip */}
          <div className="bg-white border-b border-[#DDE2DC] px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono">
            <div className="flex items-center gap-1.5">
              {mlStatus === 'connected' ? (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#EEF4F2] text-[#173C35] border border-[#BED9D3] rounded-[2px]">
                  <CheckCircle2 className="w-3 h-3 text-[#267A70]" />
                  FastAPI POST /predict LIVE
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#FBECEB] text-[#A23530] border border-[#E8BFBC] rounded-[2px]">
                  <AlertTriangle className="w-3 h-3" />
                  FastAPI ML: {mlStatus.toUpperCase()}
                </span>
              )}
              {selectedWard && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#FAFBF9] text-[#252D2A] border border-[#DDE2DC] rounded-[2px]">
                  <MapPin className="w-3 h-3 text-[#267A70]" />
                  Map: {selectedWard.neighbourhood.name}
                </span>
              )}
            </div>
            <span className="text-[#5A6560]">XGBoost · RF · IsoForest · DBSCAN</span>
          </div>

          {/* Messages Stream */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[92%] rounded-[4px] px-3.5 py-2.5 text-xs leading-relaxed ${
                      isUser
                        ? 'bg-[#173C35] text-white'
                        : 'bg-white border border-[#DDE2DC] text-[#252D2A] shadow-xs'
                    }`}
                  >
                    {/* Assistant Provenance Pill */}
                    {!isUser && (
                      <div className="flex flex-wrap items-center gap-1.5 mb-1.5 pb-1.5 border-b border-[#ECEFE9] font-mono text-[10px]">
                        {msg.kind === 'verified-ml-prediction' || msg.kind === 'ml-comparison' ? (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#EEF4F2] text-[#173C35] border border-[#BED9D3] rounded-[2px] font-semibold">
                            <ShieldCheck className="w-3 h-3 text-[#267A70]" />
                            VERIFIED FASTAPI ML PREDICTION
                          </span>
                        ) : msg.kind === 'input-required' ? (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#FBF4E7] text-[#8F6118] border border-[#E6CF9F] rounded-[2px] font-semibold">
                            <Cpu className="w-3 h-3" />
                            11 INPUTS REQUIRED (NO PREDICTION INVENTED)
                          </span>
                        ) : msg.kind === 'error' ? (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#FBECEB] text-[#A23530] border border-[#E8BFBC] rounded-[2px] font-semibold">
                            <ShieldAlert className="w-3 h-3" />
                            PREDICTION API ERROR
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#FAFBF9] text-[#5A6560] border border-[#DDE2DC] rounded-[2px] font-semibold">
                            INFORMATIONAL / SURVEILLANCE CONTEXT
                          </span>
                        )}

                        {msg.geminiStatus?.used && (
                          <span className="text-[#5A6560]">· Gemini Explanation</span>
                        )}
                        {msg.geminiStatus && !msg.geminiStatus.used && msg.geminiStatus.error && (
                          <span
                            className="text-[#8F6118]"
                            title={msg.geminiStatus.error}
                          >
                            · Deterministic Summary (Gemini offline)
                          </span>
                        )}
                      </div>
                    )}

                    {/* Message Text */}
                    <div className="whitespace-pre-wrap">{msg.text}</div>

                    {/* Transparent Gemini Error Note if /api/ai/chat failed */}
                    {!isUser &&
                      msg.geminiStatus &&
                      !msg.geminiStatus.used &&
                      msg.geminiStatus.error && (
                        <div className="mt-2 px-2 py-1 bg-[#FBF4E7] border border-[#E6CF9F] rounded-[2px] text-[10px] text-[#6D4910] font-mono">
                          Gemini NLU notice: {msg.geminiStatus.error}
                        </div>
                      )}

                    {/* Verified ML Prediction Cards */}
                    {msg.predictions && msg.predictions.length > 0 && (
                      <div className="space-y-2">
                        {msg.predictions.map((card, i) => (
                          <PredictionResultCard
                            key={`${msg.id}_card_${i}`}
                            card={card}
                          />
                        ))}
                      </div>
                    )}

                    {/* Strict 11-Input Collection Form when values are missing */}
                    {msg.missingInputsPrompt && (
                      <MissingInputsCollectorCard
                        prompt={msg.missingInputsPrompt}
                        disabled={isTyping}
                        onSubmitFeatures={handleMissingFormSubmit}
                      />
                    )}
                  </div>

                  {/* Timestamp */}
                  <span className="text-[10px] font-mono text-[#5A6560] mt-1 px-1">
                    {isUser ? 'You' : 'HEALTHSHIELD AI'} · {formatTime(msg.timestamp)}
                  </span>
                </div>
              );
            })}

            {/* Typing Indicator */}
            {isTyping && (
              <div className="flex flex-col items-start">
                <div className="bg-white border border-[#DDE2DC] rounded-[4px] px-3.5 py-2.5 text-xs text-[#5A6560] flex items-center gap-2">
                  <span className="flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#267A70] animate-bounce" />
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-[#267A70] animate-bounce"
                      style={{ animationDelay: '150ms' }}
                    />
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-[#267A70] animate-bounce"
                      style={{ animationDelay: '300ms' }}
                    />
                  </span>
                  <span className="font-mono text-[11px]">
                    Querying FastAPI POST /predict &amp; analyzing ward intelligence...
                  </span>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Quick Prompt Chips */}
          <div className="bg-white border-t border-[#E4E8E2] px-3 py-2 flex items-center gap-1.5 overflow-x-auto">
            {quickPrompts.map((qp) => (
              <button
                key={qp}
                type="button"
                disabled={isTyping}
                onClick={() => sendQuery(qp)}
                className="shrink-0 px-2.5 py-1 bg-[#FAFBF9] hover:bg-[#EEF4F2] border border-[#DDE2DC] hover:border-[#267A70] text-[#252D2A] rounded-[3px] text-[11px] transition-colors cursor-pointer disabled:opacity-50"
              >
                {qp}
              </button>
            ))}
          </div>

          {/* Chat Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendQuery(input);
            }}
            className="bg-white border-t border-[#DDE2DC] p-3 flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={isTyping}
              placeholder="Ask about a ward, compare areas, or request a prediction..."
              className="flex-1 px-3 py-2 bg-[#FAFBF9] border border-[#CED4CC] focus:border-[#267A70] rounded-[3px] text-xs text-[#252D2A] focus:outline-none"
            />
            <button
              type="submit"
              disabled={!input.trim() || isTyping}
              aria-label="Send message to HEALTHSHIELD AI"
              className="px-3 py-2 bg-[#173C35] hover:bg-[#1E4E45] disabled:opacity-50 text-white rounded-[3px] cursor-pointer disabled:cursor-not-allowed flex items-center gap-1.5 text-xs font-medium"
            >
              <Send className="w-3.5 h-3.5" />
              Send
            </button>
          </form>
        </div>
      )}
    </>
  );
};
