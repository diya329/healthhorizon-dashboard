import {
  AiChatMessage,
  AiMissingInputsPrompt,
  AiPredictionCardData,
  ColabSampleRow,
  CommunityReport,
  EnvironmentalObservation,
  HealthAlert,
  MlFeaturePayload,
  MlPredictionResult,
  NeighbourhoodRiskAssessment,
  WeatherSnapshot,
} from '../types/healthshield';
import {
  extractWardMlFeatures,
  normalizeApiBaseUrl,
  predictSingleNeighbourhood,
} from './mlPredictionService';

export const REQUIRED_ML_FEATURE_SPECS: Array<{
  key: Exclude<keyof MlFeaturePayload, 'historical_avg_fever'>;
  label: string;
  unit: string;
  step: string;
  integer?: boolean;
}> = [
  { key: 'neighbourhood_id', label: 'Neighbourhood ID', unit: 'id', step: 'any' },
  { key: 'temperature', label: 'Temperature', unit: '°C', step: '0.1' },
  { key: 'rainfall', label: 'Rainfall', unit: 'mm', step: '0.1' },
  { key: 'humidity', label: 'Humidity', unit: '%', step: '1' },
  {
    key: 'water_supply_interruptions',
    label: 'Water Supply Interruptions',
    unit: 'events',
    step: '1',
    integer: true,
  },
  {
    key: 'mosquito_activity_index',
    label: 'Mosquito Activity Index',
    unit: '0–10',
    step: '0.1',
  },
  { key: 'fever_cases', label: 'Fever Cases', unit: 'cases', step: '1', integer: true },
  { key: 'diarrhoea_cases', label: 'Diarrhoea Cases', unit: 'cases', step: '1', integer: true },
  { key: 'vomiting_cases', label: 'Vomiting Cases', unit: 'cases', step: '1', integer: true },
  {
    key: 'population_density',
    label: 'Population Density',
    unit: '/km²',
    step: '50',
  },
  {
    key: 'historical_avg_fever_cases',
    label: 'Historical Avg Fever',
    unit: 'cases',
    step: '0.1',
  },
];

export interface AssistantRunParams {
  question: string;
  history: AiChatMessage[];
  mlApiUrl: string;
  assessments: NeighbourhoodRiskAssessment[];
  reports: CommunityReport[];
  environmental: EnvironmentalObservation[];
  weather: WeatherSnapshot | null;
  alerts: HealthAlert[];
  selectedNeighbourhoodId: string | null;
  mlPredictions: Record<string, MlPredictionResult>;
  latestChatPrediction: AiPredictionCardData | null;
  colabDemoActive: boolean;
  colabSampleRows: ColabSampleRow[];
}

function matchNeighbourhoodsInText(
  text: string,
  assessments: NeighbourhoodRiskAssessment[]
): NeighbourhoodRiskAssessment[] {
  const low = text.toLowerCase();
  const matches: Array<{ idx: number; item: NeighbourhoodRiskAssessment }> = [];

  for (const a of assessments) {
    const nb = a.neighbourhood;
    const candidates = [
      nb.name.toLowerCase(),
      nb.name.toLowerCase().replace(/\s*\(.*?\)\s*/g, '').trim(),
      nb.id.toLowerCase(),
      nb.id.replace(/^nb_/, '').replace(/_/g, ' '),
      nb.wardCode.toLowerCase(),
    ].filter((c) => c.length >= 3);

    let earliest = -1;
    for (const c of candidates) {
      const pos = low.indexOf(c);
      if (pos !== -1 && (earliest === -1 || pos < earliest)) {
        earliest = pos;
      }
    }
    if (earliest !== -1) {
      matches.push({ idx: earliest, item: a });
    }
  }

  return matches.sort((x, y) => x.idx - y.idx).map((m) => m.item);
}

/**
 * Extract ONLY explicitly stated numerical parameters and neighbourhood_id from user text.
 * Never invents or fills missing values.
 */
export function extractExplicitFeaturesFromText(text: string): Partial<MlFeaturePayload> {
  const partial: Partial<MlFeaturePayload> = {};
  const patterns: Array<{
    key: keyof Omit<MlFeaturePayload, 'neighbourhood_id' | 'historical_avg_fever'>;
    regex: RegExp;
  }> = [
    { key: 'temperature', regex: /(?:temp(?:erature)?)\s*(?:=|:|is|at|of)?\s*(-?\d+(?:\.\d+)?)/i },
    { key: 'rainfall', regex: /(?:rain(?:fall)?)\s*(?:=|:|is|at|of)?\s*(\d+(?:\.\d+)?)/i },
    { key: 'humidity', regex: /(?:humidity)\s*(?:=|:|is|at|of)?\s*(\d+(?:\.\d+)?)/i },
    {
      key: 'water_supply_interruptions',
      regex: /(?:water\s*(?:supply)?\s*interruptions?|water\s*disruptions?)\s*(?:=|:|is|at|of)?\s*(\d+)/i,
    },
    {
      key: 'mosquito_activity_index',
      regex: /(?:mosquito(?:\s*activity)?(?:\s*index)?)\s*(?:=|:|is|at|of)?\s*(\d+(?:\.\d+)?)/i,
    },
    {
      key: 'historical_avg_fever_cases',
      regex: /(?:hist(?:orical)?\s*avg\s*fever(?:\s*cases)?)\s*(?:=|:|is|at|of)?\s*(\d+(?:\.\d+)?)/i,
    },
    { key: 'fever_cases', regex: /(?:fever(?:\s*cases)?)\s*(?:=|:|is|at|of)?\s*(\d+)/i },
    {
      key: 'diarrhoea_cases',
      regex: /(?:diarrh(?:o)?ea(?:\s*cases)?)\s*(?:=|:|is|at|of)?\s*(\d+)/i,
    },
    { key: 'vomiting_cases', regex: /(?:vomiting(?:\s*cases)?)\s*(?:=|:|is|at|of)?\s*(\d+)/i },
    {
      key: 'population_density',
      regex: /(?:pop(?:ulation)?\s*density)\s*(?:=|:|is|at|of)?\s*(\d+(?:\.\d+)?)/i,
    },
  ];

  // Extract historical_avg_fever first, then strip it from temporary text so fever_cases doesn't double-match
  const histMatch = text.match(
    /(?:hist(?:orical)?\s*avg\s*fever(?:\s*cases)?)\s*(?:=|:|is|at|of)?\s*(\d+(?:\.\d+)?)/i
  );
  const cleanedForFever = histMatch ? text.replace(histMatch[0], '') : text;

  for (const p of patterns) {
    const source = p.key === 'fever_cases' ? cleanedForFever : text;
    const m = source.match(p.regex);
    if (m && m[1] !== undefined) {
      const val = Number(m[1]);
      if (Number.isFinite(val)) {
        partial[p.key] = val;
      }
    }
  }

  const nbIdMatch = text.match(
    /(?:neighbourhood_id|neighborhood_id|ward_id)\s*(?:=|:|is)?\s*([A-Za-z0-9_-]+)/i
  );
  if (nbIdMatch?.[1]) {
    partial.neighbourhood_id = nbIdMatch[1].trim();
  }

  return partial;
}

function getMissingFeatureLabels(partial: Partial<MlFeaturePayload>): string[] {
  const missing: string[] = [];
  for (const spec of REQUIRED_ML_FEATURE_SPECS) {
    const val = partial[spec.key];
    if (spec.key === 'neighbourhood_id') {
      if (typeof val !== 'string' || !val.trim()) {
        missing.push(spec.label);
      }
    } else if (val === undefined || val === null || !Number.isFinite(Number(val))) {
      missing.push(spec.label);
    }
  }
  return missing;
}

async function queryGeminiExplanation(
  question: string,
  history: AiChatMessage[],
  contextSummary: Record<string, unknown>
): Promise<{ used: boolean; answer?: string; model?: string; error?: string }> {
  try {
    const res = await fetch('/api/ai/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question,
        history: history.slice(-6).map((h) => ({ role: h.role, text: h.text })),
        contextSummary,
      }),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      answer?: string;
      model?: string;
      error?: string;
    };
    if (!res.ok || !data.ok || !data.answer) {
      return {
        used: false,
        error: data.error || `Gemini API endpoint returned HTTP ${res.status}`,
      };
    }
    return {
      used: true,
      answer: data.answer,
      model: data.model,
    };
  } catch (err) {
    return {
      used: false,
      error: err instanceof Error ? err.message : 'Unable to reach /api/ai/chat.',
    };
  }
}

function buildDeterministicExplanationFromCards(
  cards: AiPredictionCardData[],
  assessments: NeighbourhoodRiskAssessment[],
  colabDemoActive: boolean
): string {
  if (cards.length === 2) {
    const [a, b] = cards;
    const higher =
      a.result.predicted_risk_score >= b.result.predicted_risk_score ? a : b;
    return `Verified FastAPI POST /predict comparison (${colabDemoActive ? 'Synthetic Colab Demo Data' : 'Simulated Surveillance Inputs — verification required'}): ${a.neighbourhoodName} scored ${a.result.predicted_risk_score.toFixed(1)}/100 (${a.result.predicted_risk_category}, ${a.result.investigation_priority}) compared to ${b.neighbourhoodName} at ${b.result.predicted_risk_score.toFixed(1)}/100 (${b.result.predicted_risk_category}, ${b.result.investigation_priority}). ${higher.neighbourhoodName} currently carries the higher investigation priority score.`;
  }
  if (cards.length === 1) {
    const c = cards[0];
    const p = c.payload;
    const feverDelta =
      p.historical_avg_fever_cases > 0
        ? `${(((p.fever_cases - p.historical_avg_fever_cases) / p.historical_avg_fever_cases) * 100).toFixed(0)}% vs historical fever baseline (${p.historical_avg_fever_cases})`
        : `${p.fever_cases} fever cases`;
    return `Verified FastAPI POST /predict result for ${c.neighbourhoodName}: Category "${c.result.predicted_risk_category}", Risk Score ${c.result.predicted_risk_score.toFixed(1)}/100, Investigation Priority "${c.result.investigation_priority}". Submitted telemetry includes ${p.fever_cases} fever cases (${feverDelta}), ${p.diarrhoea_cases} diarrhoea cases, ${p.vomiting_cases} vomiting cases, ${p.water_supply_interruptions} water interruptions, rainfall ${p.rainfall} mm, and mosquito index ${p.mosquito_activity_index}. Recommended action: ${c.result.recommended_preventive_action} (Early-warning prioritisation only — requires field verification.)`;
  }
  const top = assessments[0];
  if (!top) {
    return 'No monitored neighbourhood records are available.';
  }
  return `Surveillance overview: ${top.neighbourhood.name} currently leads the ward ranking at ${top.riskScore}/100 (${top.classification}). Connect or query a ward to run a fresh POST /predict assessment.`;
}

function buildPredictionCard(
  neighbourhoodName: string,
  payload: MlFeaturePayload,
  result: MlPredictionResult,
  endpointUsed: string,
  isSimulatedData: boolean
): AiPredictionCardData {
  return {
    neighbourhoodName,
    isSimulatedData,
    payload,
    result,
    endpointUsed,
  };
}

export async function runCustomPredictionInChat(
  payload: MlFeaturePayload,
  question: string,
  history: AiChatMessage[],
  mlApiUrl: string,
  assessments: NeighbourhoodRiskAssessment[],
  colabDemoActive: boolean
): Promise<{
  message: AiChatMessage;
  predictionResult?: MlPredictionResult;
  predictionCard?: AiPredictionCardData;
}> {
  const base = normalizeApiBaseUrl(mlApiUrl);
  if (!base) {
    return {
      message: {
        id: `ai_${Date.now()}`,
        role: 'assistant',
        timestamp: new Date().toISOString(),
        kind: 'error',
        text: 'FastAPI ML backend URL is not configured. Configure https://healthhorizon-ml-api.onrender.com in Settings before running predictions.',
      },
    };
  }

  const endpoint = `${base}/predict`;
  try {
    const result = await predictSingleNeighbourhood(base, payload);
    const matchedNb = assessments.find((a) => a.neighbourhood.id === payload.neighbourhood_id);
    const card = buildPredictionCard(
      matchedNb ? matchedNb.neighbourhood.name : payload.neighbourhood_id,
      payload,
      result,
      endpoint,
      colabDemoActive || Boolean(matchedNb?.neighbourhood.isSimulated ?? true)
    );

    const gemini = await queryGeminiExplanation(question, history, {
      mode: 'VERIFIED_ML_PREDICTION',
      datasetNotice:
        'Custom user-supplied or simulated/synthetic demonstration inputs — early-warning investigation prioritisation only, NOT a real-world outbreak confirmation.',
      fastApiEndpoint: endpoint,
      submittedInputs: payload,
      verifiedPrediction: {
        neighbourhood_id: result.neighbourhood_id,
        predicted_risk_category: result.predicted_risk_category,
        risk_score: result.predicted_risk_score,
        investigation_priority: result.investigation_priority,
        recommended_action: result.recommended_preventive_action,
        prediction_source: result.prediction_source ?? 'trained_ml_models',
        data_type: result.data_type,
      },
    });

    const text =
      gemini.used && gemini.answer
        ? gemini.answer
        : buildDeterministicExplanationFromCards([card], assessments, colabDemoActive);

    return {
      predictionResult: result,
      predictionCard: card,
      message: {
        id: `ai_${Date.now()}`,
        role: 'assistant',
        timestamp: new Date().toISOString(),
        kind: 'verified-ml-prediction',
        text,
        predictions: [card],
        geminiStatus: gemini.used
          ? { used: true, model: gemini.model }
          : { used: false, error: gemini.error },
      },
    };
  } catch (err) {
    return {
      message: {
        id: `ai_${Date.now()}`,
        role: 'assistant',
        timestamp: new Date().toISOString(),
        kind: 'error',
        text: `Failed to obtain prediction from ${endpoint}: ${
          err instanceof Error ? err.message : 'Unknown error'
        }. No fabricated prediction was generated.`,
      },
    };
  }
}

export async function processAiAssistantQuery(params: AssistantRunParams): Promise<{
  message: AiChatMessage;
  newPredictions?: Record<string, MlPredictionResult>;
  latestCard?: AiPredictionCardData;
}> {
  const {
    question,
    history,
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
  } = params;

  const qLow = question.toLowerCase();
  const base = normalizeApiBaseUrl(mlApiUrl);
  const explicitNumbers = extractExplicitFeaturesFromText(question);
  const hasExplicitNumbers = Object.keys(explicitNumbers).length > 0;
  const mentionedWards = matchNeighbourhoodsInText(question, assessments);

  const isCustomPredictIntent =
    hasExplicitNumbers ||
    /\b(custom\s+predict|predict\s+(?:with|for\s+a\s+new|risk\s+for\s+new)|enter\s+features|new\s+neighbourhood)\b/i.test(
      qLow
    );

  // Rule 5: Never invent missing inputs when user provides custom/partial values or asks for a custom prediction
  if (isCustomPredictIntent) {
    if (mentionedWards.length === 1 && !explicitNumbers.neighbourhood_id) {
      explicitNumbers.neighbourhood_id = mentionedWards[0].neighbourhood.id;
    }
    const missing = getMissingFeatureLabels(explicitNumbers);
    if (missing.length > 0) {
      const prompt: AiMissingInputsPrompt = {
        promptId: `req_${Date.now()}`,
        reason:
          'To run your trained XGBoost and Random Forest models via POST /predict without inventing missing inputs, please supply all 10 numerical features and the Neighbourhood ID below.',
        partialValues: explicitNumbers,
        missingFields: missing,
      };
      return {
        message: {
          id: `ai_${Date.now()}`,
          role: 'assistant',
          timestamp: new Date().toISOString(),
          kind: 'input-required',
          text: `I parsed ${11 - missing.length} of 11 required inputs from your message. Please complete the remaining ${missing.length} required field(s) before I call POST /predict:`,
          missingInputsPrompt: prompt,
        },
      };
    }

    const completePayload = explicitNumbers as MlFeaturePayload;
    const customRes = await runCustomPredictionInChat(
      completePayload,
      question,
      history,
      mlApiUrl,
      assessments,
      colabDemoActive
    );
    return {
      message: customRes.message,
      newPredictions: customRes.predictionResult
        ? { [completePayload.neighbourhood_id]: customRes.predictionResult }
        : undefined,
      latestCard: customRes.predictionCard,
    };
  }

  // Detect Compare Intent
  const isCompareIntent = /\b(compare|versus|vs\.?|difference\s+between|between\s+two)\b/i.test(
    qLow
  );

  // Detect Immediate Attention / Highest Risk Intent
  const isImmediateAttentionIntent =
    /\b(immediate\s+attention|highest\s+risk|most\s+urgent|worst|top\s+priority|which\s+(?:neighbourhood|ward|area)\s+needs)\b/i.test(
      qLow
    );

  // Detect Explain Latest Prediction Intent
  const isExplainLatestIntent =
    /\b(latest\s+prediction|last\s+prediction|recent\s+prediction|explain\s+this\s+prediction)\b/i.test(
      qLow
    );

  // Detect General Model/Methodology Question (no ward mentioned/selected or explicitly asking about models)
  const isModelMethodologyQuestion =
    mentionedWards.length === 0 &&
    /\b(how\s+do(?:es)?|what\s+(?:models|is\s+xgboost|is\s+random\s+forest|is\s+isolation\s+forest|is\s+dbscan)|architecture|explain\s+the\s+models)\b/i.test(
      qLow
    );

  if (isModelMethodologyQuestion) {
    const gemini = await queryGeminiExplanation(question, history, {
      mode: 'GENERAL_MODEL_INFO',
      models: [
        'XGBoost Classifier (healthshield_classifier.pkl) — predicts neighbourhood health risk categories',
        'Random Forest Regressor (healthshield_regressor.pkl) — predicts numerical risk score (0-100)',
        'Isolation Forest — detects symptom anomalies vs baselines',
        'DBSCAN — identifies geographical clusters',
      ],
      endpointHealthStatus: base ? `${base}/health` : 'not configured',
      monitoredWardsCount: assessments.length,
    });
    return {
      message: {
        id: `ai_${Date.now()}`,
        role: 'assistant',
        timestamp: new Date().toISOString(),
        kind: 'general-info',
        text:
          gemini.used && gemini.answer
            ? gemini.answer
            : 'HealthShield / HealthHorizon combines four analytical components: (1) XGBoost Classifier to categorise ward risk levels, (2) Random Forest Regressor to compute numerical risk scores (0–100), (3) Isolation Forest to flag statistical symptom anomalies against historical ward baselines, and (4) DBSCAN to detect spatial clusters on the live OpenStreetMap view.',
        geminiStatus: gemini.used
          ? { used: true, model: gemini.model }
          : { used: false, error: gemini.error },
      },
    };
  }

  const getWardFeatures = (a: NeighbourhoodRiskAssessment, idx: number): MlFeaturePayload => {
    const matchedColab = colabDemoActive
      ? colabSampleRows.find((r) => r.neighbourhood_id === a.neighbourhood.id) ??
        (colabSampleRows.length > 0 ? colabSampleRows[idx % colabSampleRows.length] : null)
      : null;
    return extractWardMlFeatures(a.neighbourhood, reports, environmental, weather, matchedColab);
  };

  // Handle "Compare two neighbourhoods"
  if (isCompareIntent) {
    if (!base) {
      return {
        message: {
          id: `ai_${Date.now()}`,
          role: 'assistant',
          timestamp: new Date().toISOString(),
          kind: 'error',
          text: 'FastAPI ML backend URL is not configured. Configure https://healthhorizon-ml-api.onrender.com in Settings to run a live ML comparison.',
        },
      };
    }

    let targets: NeighbourhoodRiskAssessment[] = [];
    if (mentionedWards.length >= 2) {
      targets = mentionedWards.slice(0, 2);
    } else if (mentionedWards.length === 1) {
      const other =
        assessments.find((a) => a.neighbourhood.id !== mentionedWards[0].neighbourhood.id) ??
        assessments[0];
      targets = [mentionedWards[0], other];
    } else if (selectedNeighbourhoodId) {
      const sel = assessments.find((a) => a.neighbourhood.id === selectedNeighbourhoodId);
      const topOther = assessments.find((a) => a.neighbourhood.id !== selectedNeighbourhoodId);
      targets = [sel, topOther].filter(Boolean) as NeighbourhoodRiskAssessment[];
    } else {
      targets = assessments.slice(0, 2);
    }

    if (targets.length < 2) {
      return {
        message: {
          id: `ai_${Date.now()}`,
          role: 'assistant',
          timestamp: new Date().toISOString(),
          kind: 'error',
          text: 'At least two monitored neighbourhoods are needed to run a comparison.',
        },
      };
    }

    try {
      const endpoint = `${base}/predict`;
      const cards: AiPredictionCardData[] = [];
      const newPredMap: Record<string, MlPredictionResult> = {};

      for (const ward of targets) {
        const idx = assessments.findIndex((x) => x.neighbourhood.id === ward.neighbourhood.id);
        const payload = getWardFeatures(ward, Math.max(0, idx));
        const res = await predictSingleNeighbourhood(base, payload);
        newPredMap[ward.neighbourhood.id] = res;
        cards.push(
          buildPredictionCard(
            ward.neighbourhood.name,
            payload,
            res,
            endpoint,
            colabDemoActive || ward.neighbourhood.isSimulated
          )
        );
      }

      const gemini = await queryGeminiExplanation(question, history, {
        mode: 'ML_COMPARISON',
        datasetNotice: colabDemoActive
          ? 'SYNTHETIC COLAB DEMO DATA — not a real-world outbreak confirmation.'
          : 'Simulated municipal surveillance dataset — early-warning prioritisation only.',
        comparedWards: cards.map((c) => ({
          name: c.neighbourhoodName,
          inputs: c.payload,
          verifiedPrediction: {
            predicted_risk_category: c.result.predicted_risk_category,
            risk_score: c.result.predicted_risk_score,
            investigation_priority: c.result.investigation_priority,
            recommended_action: c.result.recommended_preventive_action,
          },
        })),
      });

      return {
        newPredictions: newPredMap,
        latestCard: cards[0],
        message: {
          id: `ai_${Date.now()}`,
          role: 'assistant',
          timestamp: new Date().toISOString(),
          kind: 'ml-comparison',
          text:
            gemini.used && gemini.answer
              ? gemini.answer
              : buildDeterministicExplanationFromCards(cards, assessments, colabDemoActive),
          predictions: cards,
          geminiStatus: gemini.used
            ? { used: true, model: gemini.model }
            : { used: false, error: gemini.error },
        },
      };
    } catch (err) {
      return {
        message: {
          id: `ai_${Date.now()}`,
          role: 'assistant',
          timestamp: new Date().toISOString(),
          kind: 'error',
          text: `Unable to complete ML comparison via ${base}/predict: ${
            err instanceof Error ? err.message : 'Unknown error'
          }`,
        },
      };
    }
  }

  // Handle "Explain the latest prediction"
  if (isExplainLatestIntent && latestChatPrediction) {
    const gemini = await queryGeminiExplanation(question, history, {
      mode: 'EXPLAIN_LATEST_PREDICTION',
      datasetNotice:
        'Early-warning investigation prioritisation using simulated/synthetic surveillance telemetry — NOT a real-world outbreak confirmation.',
      predictionCard: latestChatPrediction,
    });
    return {
      message: {
        id: `ai_${Date.now()}`,
        role: 'assistant',
        timestamp: new Date().toISOString(),
        kind: 'verified-ml-prediction',
        text:
          gemini.used && gemini.answer
            ? gemini.answer
            : buildDeterministicExplanationFromCards(
                [latestChatPrediction],
                assessments,
                colabDemoActive
              ),
        predictions: [latestChatPrediction],
        geminiStatus: gemini.used
          ? { used: true, model: gemini.model }
          : { used: false, error: gemini.error },
      },
    };
  }

  // Determine target ward (explicit mention > selected map ward > highest priority ward if asking "immediate attention" or "latest")
  let targetWard: NeighbourhoodRiskAssessment | undefined = mentionedWards[0];
  if (!targetWard && selectedNeighbourhoodId) {
    targetWard = assessments.find((a) => a.neighbourhood.id === selectedNeighbourhoodId);
  }
  if (!targetWard && (isImmediateAttentionIntent || isExplainLatestIntent)) {
    targetWard = assessments[0];
  }

  // Check if user says "this neighbourhood" / "this area" without selecting any ward on the map
  const referencesImplicitThisWard =
    /\b(this\s+(?:neighbourhood|neighborhood|area|ward|location)|here|selected\s+ward)\b/i.test(
      qLow
    );
  if (!targetWard && referencesImplicitThisWard) {
    const prompt: AiMissingInputsPrompt = {
      promptId: `req_${Date.now()}`,
      reason:
        'No neighbourhood is currently selected on the map. Either click a ward on the Live Health Map, or select/enter the 10 features + Neighbourhood ID below to run a real POST /predict query:',
      partialValues: {},
      missingFields: REQUIRED_ML_FEATURE_SPECS.map((s) => s.label),
    };
    return {
      message: {
        id: `ai_${Date.now()}`,
        role: 'assistant',
        timestamp: new Date().toISOString(),
        kind: 'input-required',
        text: 'Select a neighbourhood on the map or enter the 11 required prediction inputs below so I can query your FastAPI POST /predict endpoint.',
        missingInputsPrompt: prompt,
      },
    };
  }

  // If we have a target ward, run a live POST /predict call using that ward's real recorded telemetry!
  if (targetWard) {
    if (!base) {
      return {
        message: {
          id: `ai_${Date.now()}`,
          role: 'assistant',
          timestamp: new Date().toISOString(),
          kind: 'error',
          text: `FastAPI ML backend URL is not configured, so I cannot run POST /predict for ${targetWard.neighbourhood.name}. Configure https://healthhorizon-ml-api.onrender.com in Settings.`,
        },
      };
    }

    const idx = assessments.findIndex((a) => a.neighbourhood.id === targetWard!.neighbourhood.id);
    const payload = getWardFeatures(targetWard, Math.max(0, idx));
    const endpoint = `${base}/predict`;

    try {
      const result = await predictSingleNeighbourhood(base, payload);
      const card = buildPredictionCard(
        targetWard.neighbourhood.name,
        payload,
        result,
        endpoint,
        colabDemoActive || targetWard.neighbourhood.isSimulated
      );

      const rankingSummary = assessments.slice(0, 5).map((a) => ({
        name: a.neighbourhood.name,
        id: a.neighbourhood.id,
        score: mlPredictions[a.neighbourhood.id]?.predicted_risk_score ?? a.riskScore,
        category:
          mlPredictions[a.neighbourhood.id]?.predicted_risk_category ?? a.classification,
      }));

      const gemini = await queryGeminiExplanation(question, history, {
        mode: 'VERIFIED_ML_PREDICTION',
        datasetNotice: colabDemoActive
          ? 'SYNTHETIC COLAB DEMO DATA — do NOT claim this represents a real-world disease outbreak.'
          : 'Simulated municipal surveillance dataset — early-warning investigation prioritisation only, NOT a confirmed outbreak or clinical diagnosis.',
        fastApiEndpoint: endpoint,
        wardInfo: {
          name: targetWard.neighbourhood.name,
          wardCode: targetWard.neighbourhood.wardCode,
          zone: targetWard.neighbourhood.zone,
          populationEstimate: targetWard.neighbourhood.populationEstimate,
          reports7d: targetWard.metrics.reports7d,
          baselineDeltaPct: targetWard.metrics.baselineDeltaPct,
          topSymptoms: targetWard.metrics.topSymptoms,
        },
        submittedInputs: payload,
        verifiedPrediction: {
          neighbourhood_id: result.neighbourhood_id,
          predicted_risk_category: result.predicted_risk_category,
          risk_score: result.predicted_risk_score,
          investigation_priority: result.investigation_priority,
          recommended_action: result.recommended_preventive_action,
          prediction_source: result.prediction_source ?? 'trained_ml_models',
          data_type: result.data_type,
        },
        topRankedWardsContext: rankingSummary,
        activeOpenAlerts: alerts
          .filter((a) => a.status !== 'Resolved' && a.status !== 'Dismissed')
          .slice(0, 5)
          .map((a) => ({
            code: a.alertCode,
            neighbourhoodName: a.neighbourhoodName,
            riskScore: a.riskScore,
            status: a.status,
          })),
      });

      return {
        newPredictions: { [targetWard.neighbourhood.id]: result },
        latestCard: card,
        message: {
          id: `ai_${Date.now()}`,
          role: 'assistant',
          timestamp: new Date().toISOString(),
          kind: 'verified-ml-prediction',
          text:
            gemini.used && gemini.answer
              ? gemini.answer
              : buildDeterministicExplanationFromCards([card], assessments, colabDemoActive),
          predictions: [card],
          geminiStatus: gemini.used
            ? { used: true, model: gemini.model }
            : { used: false, error: gemini.error },
        },
      };
    } catch (err) {
      return {
        message: {
          id: `ai_${Date.now()}`,
          role: 'assistant',
          timestamp: new Date().toISOString(),
          kind: 'error',
          text: `FastAPI prediction failed at ${endpoint}: ${
            err instanceof Error ? err.message : 'Unknown error'
          }. No prediction values were fabricated.`,
        },
      };
    }
  }

  // Fallback general surveillance query using verified dashboard context only (no fabricated ML prediction card)
  const openAlerts = alerts.filter(
    (a) => a.status !== 'Resolved' && a.status !== 'Dismissed'
  );
  const gemini = await queryGeminiExplanation(question, history, {
    mode: 'GENERAL_SURVEILLANCE_SUMMARY',
    datasetNotice: colabDemoActive
      ? 'SYNTHETIC COLAB DEMO DATA active.'
      : 'Simulated municipal surveillance dataset — early-warning investigation prioritisation only.',
    topWards: assessments.slice(0, 5).map((a) => ({
      name: a.neighbourhood.name,
      id: a.neighbourhood.id,
      score: mlPredictions[a.neighbourhood.id]?.predicted_risk_score ?? a.riskScore,
      category: mlPredictions[a.neighbourhood.id]?.predicted_risk_category ?? a.classification,
      recommended_action: mlPredictions[a.neighbourhood.id]?.recommended_preventive_action,
    })),
    openAlertsCount: openAlerts.length,
    openAlerts: openAlerts.slice(0, 5).map((a) => ({
      code: a.alertCode,
      ward: a.neighbourhoodName,
      score: a.riskScore,
      status: a.status,
    })),
  });

  const top = assessments[0];
  return {
    message: {
      id: `ai_${Date.now()}`,
      role: 'assistant',
      timestamp: new Date().toISOString(),
      kind: 'general-info',
      text:
        gemini.used && gemini.answer
          ? gemini.answer
          : `Surveillance Summary (Simulated Demo Context): There are ${openAlerts.length} open alerts across ${assessments.length} monitored Indore wards. ${
              top
                ? `Highest current ward score: ${top.neighbourhood.name} (${top.riskScore}/100, ${top.classification}).`
                : ''
            } Ask about a specific ward (e.g., Khajrana, Banganga, Vijay Nagar) or enter custom 10-feature values to run a live FastAPI POST /predict check.`,
      geminiStatus: gemini.used
        ? { used: true, model: gemini.model }
        : { used: false, error: gemini.error },
    },
  };
}
