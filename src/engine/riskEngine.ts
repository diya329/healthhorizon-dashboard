import {
  CommunityReport,
  ConfidenceLevel,
  EnvironmentalObservation,
  Neighbourhood,
  NeighbourhoodRiskAssessment,
  RiskClassification,
  RiskEngineConfig,
  SymptomCategory,
  WeatherSnapshot,
} from '../types/healthshield';

export function classifyRiskScore(score: number, config: RiskEngineConfig): RiskClassification {
  if (score >= config.highPriorityThreshold) return 'High priority';
  if (score >= config.elevatedThreshold) return 'Elevated';
  if (score >= config.watchThreshold) return 'Watch';
  return 'Normal';
}

export function assessNeighbourhoodRisk(
  neighbourhood: Neighbourhood,
  allReports: CommunityReport[],
  allEnv: EnvironmentalObservation[],
  weather: WeatherSnapshot | null,
  config: RiskEngineConfig,
  nowMs: number = Date.now()
): NeighbourhoodRiskAssessment {
  const nbReports = allReports.filter((r) => r.neighbourhoodId === neighbourhood.id);
  const nbEnv = allEnv.filter((e) => e.neighbourhoodId === neighbourhood.id);

  const ms24h = 24 * 3600 * 1000;
  const ms72h = 72 * 3600 * 1000;
  const ms5d = 5 * 24 * 3600 * 1000;
  const ms7d = 7 * 24 * 3600 * 1000;

  const reports24hList = nbReports.filter((r) => nowMs - new Date(r.submittedAt).getTime() <= ms24h);
  const reports72hList = nbReports.filter((r) => nowMs - new Date(r.submittedAt).getTime() <= ms72h);
  const reports5dList = nbReports.filter((r) => nowMs - new Date(r.submittedAt).getTime() <= ms5d);
  const reports7dList = nbReports.filter((r) => nowMs - new Date(r.submittedAt).getTime() <= ms7d);

  const reports24h = reports24hList.length;
  const reports72h = reports72hList.length;
  const reports7d = reports7dList.length;
  const totalReports = nbReports.length;

  const peopleAffected72h = reports72hList.reduce((acc, r) => acc + r.peopleAffected, 0);
  const peopleAffected7d = reports7dList.reduce((acc, r) => acc + r.peopleAffected, 0);

  // Weighted recent daily rate: combine 72h report cadence with people-affected volume factor
  const effectiveVolume72h = reports72h + Math.max(0, peopleAffected72h - reports72h) * 0.28;
  const currentDailyRate = Number((effectiveVolume72h / 3).toFixed(2));
  const baseline = Math.max(0.4, neighbourhood.baselineDailyReports);
  const surgeRatio = currentDailyRate / baseline;
  const baselineDeltaPct = Math.round((surgeRatio - 1) * 100);

  // Distinct active days in last 5 days
  const activeDayKeys = new Set(reports5dList.map((r) => r.submittedAt.slice(0, 10)));
  const activeDaysLast5 = activeDayKeys.size;

  // Top symptom breakdown (7d, fallback to all if 7d empty)
  const breakdownSource = reports7dList.length > 0 ? reports7dList : nbReports;
  const symptomCounts = new Map<SymptomCategory, { count: number; people: number }>();
  for (const r of breakdownSource) {
    const prev = symptomCounts.get(r.symptomCategory) ?? { count: 0, people: 0 };
    symptomCounts.set(r.symptomCategory, {
      count: prev.count + 1,
      people: prev.people + r.peopleAffected,
    });
  }
  const topSymptoms = Array.from(symptomCounts.entries())
    .map(([category, v]) => ({ category, count: v.count, people: v.people }))
    .sort((a, b) => b.count - a.count || b.people - a.people);

  // Latest report timestamp
  const sortedByTime = [...nbReports].sort(
    (a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime()
  );
  const latestReportAt = sortedByTime[0]?.submittedAt ?? null;

  // --- 1. Community Health Sub-Score (scaled to config.communityWeight, default 45) ---
  // Surge ratio component (0 to 0.50 of communityWeight)
  const surgeNorm = Math.min(1, Math.max(0, (surgeRatio - 1) / 2.2));
  // Independent report count in 72h (0 to 0.28 of communityWeight)
  const countNorm = Math.min(1, reports72h / 6);
  // Multi-day recurrence over 5 days (0 to 0.22 of communityWeight)
  const recurrenceNorm = Math.min(1, Math.max(0, (activeDaysLast5 - 1) / 3));

  const communityScore =
    config.communityWeight * (0.5 * surgeNorm + 0.28 * countNorm + 0.22 * recurrenceNorm);

  // --- 2. Environmental Sub-Score (scaled to config.environmentalWeight, default 25) ---
  const env7d = nbEnv.filter((e) => nowMs - new Date(e.observedAt).getTime() <= ms7d);
  const waterloggingCount7d =
    env7d.filter((e) => e.type === 'Waterlogging' || e.type === 'Standing Water').length +
    reports7dList.filter(
      (r) =>
        r.environmentalObservation === 'Waterlogging' ||
        r.environmentalObservation === 'Standing Water'
    ).length;

  const waterDisruptionCount7d =
    env7d.filter((e) => e.type === 'Water Supply Disruption' || e.type === 'Drainage Overflow')
      .length +
    reports7dList.filter(
      (r) =>
        r.environmentalObservation === 'Water Supply Disruption' ||
        r.environmentalObservation === 'Drainage Overflow'
    ).length;

  const highSeverityEnv = env7d.filter((e) => e.severity === 'High').length;
  const maxRainfall24h = Math.max(
    weather?.current.precipitationMm ?? 0,
    ...env7d.map((e) => e.rainfallMm24h)
  );
  const tempC = weather?.current.temperatureC ?? env7d[0]?.temperatureC ?? 28;

  const waterloggingFactor = Math.min(1, waterloggingCount7d / 3);
  const waterDisruptionFactor = Math.min(1, waterDisruptionCount7d / 2.5);
  const rainfallFactor = Math.min(1, maxRainfall24h / 40);
  const heatFactor = tempC >= 37 ? Math.min(1, (tempC - 35) / 8) : 0;
  const severityBoost = Math.min(1, highSeverityEnv / 2);

  const environmentalScore =
    config.environmentalWeight *
    Math.min(
      1,
      0.34 * waterDisruptionFactor +
        0.3 * waterloggingFactor +
        0.18 * rainfallFactor +
        0.12 * severityBoost +
        0.06 * heatFactor
    );

  // --- 3. Historical / Seasonal Deviation Sub-Score (scaled to config.historicalWeight, default 15) ---
  const stdDev = Math.max(0.25, neighbourhood.seasonalStdDev);
  const zScore = (currentDailyRate - baseline) / stdDev;
  const zNorm = Math.min(1, Math.max(0, zScore / 3.2));
  const historicalScore = config.historicalWeight * zNorm;

  // --- 4. Healthcare Signals Sub-Score (scaled to config.healthcareWeight, default 15) ---
  const opdNorm = Math.min(1, Math.max(0, (neighbourhood.opdTrendMultiplier - 1) / 0.65));
  const facilityFlagNorm = Math.min(1, neighbourhood.facilityAlertsCount / 2);
  const healthcareScore = config.healthcareWeight * (0.65 * opdNorm + 0.35 * facilityFlagNorm);

  const rawTotal = communityScore + environmentalScore + historicalScore + healthcareScore;
  const riskScore = Math.min(100, Math.max(0, Math.round(rawTotal)));
  const classification = classifyRiskScore(riskScore, config);

  // Data completeness & confidence
  const completenessScore = Math.min(
    100,
    Math.round(
      neighbourhood.dataCompleteness * 0.7 +
        (reports7d > 0 ? 15 : 5) +
        (env7d.length > 0 || weather !== null ? 15 : 0)
    )
  );
  const confidence: ConfidenceLevel =
    completenessScore >= 85 && reports72h >= 2
      ? 'High'
      : completenessScore >= 65
        ? 'Moderate'
        : 'Low';

  // Build explainable contributing signals
  const contributingSignals: string[] = [];
  if (baselineDeltaPct >= 30) {
    const primaryCat = topSymptoms[0]?.category ?? 'Symptom';
    contributingSignals.push(
      `${primaryCat} & community reporting +${baselineDeltaPct}% above ward historical baseline (${currentDailyRate}/day vs ${baseline}/day)`
    );
  }
  if (reports72h >= 3) {
    contributingSignals.push(
      `${reports72h} independent community reports (${peopleAffected72h} affected) logged in 72 hours across ${activeDaysLast5} active day(s)`
    );
  }
  if (waterDisruptionCount7d > 0) {
    contributingSignals.push(
      `${waterDisruptionCount7d} water supply disruption or drainage overflow observation(s) in ward`
    );
  }
  if (waterloggingCount7d > 0) {
    contributingSignals.push(
      `${waterloggingCount7d} waterlogging or standing-water indicator(s) recorded`
    );
  }
  if (neighbourhood.opdTrendMultiplier >= 1.15) {
    const opdPct = Math.round((neighbourhood.opdTrendMultiplier - 1) * 100);
    contributingSignals.push(
      `Nearby facility OPD volume +${opdPct}% above seasonal expectation (${neighbourhood.facilityAlertsCount} facility flag(s))`
    );
  }
  if (contributingSignals.length === 0) {
    contributingSignals.push('Reporting volume and environmental indicators remain within expected ward baseline range.');
  }

  // Plain-language explanation
  let explanation = '';
  if (classification === 'High priority' || classification === 'Elevated') {
    explanation = `Potential anomaly flagged in ${neighbourhood.name} (${riskScore}/100, ${classification}). Current 72h reporting intensity is ${
      baselineDeltaPct >= 0 ? `+${baselineDeltaPct}%` : `${baselineDeltaPct}%`
    } vs baseline, reinforced by ${
      waterDisruptionCount7d + waterloggingCount7d > 0
        ? 'concurrent environmental hazards'
        : 'multi-day symptom recurrence'
    }. Requires field verification before confirming any clinical cluster.`;
  } else if (classification === 'Watch') {
    explanation = `${neighbourhood.name} is under Watch status (${riskScore}/100) due to a moderate uptick in ${
      topSymptoms[0]?.category ?? 'community'
    } reports (${reports72h} in 72h). Continue routine surveillance and verify data completeness.`;
  } else {
    explanation = `${neighbourhood.name} operates within normal baseline variance (${riskScore}/100). No unusual multi-day symptom clustering detected.`;
  }

  return {
    neighbourhood,
    riskScore,
    classification,
    confidence,
    dataCompleteness: completenessScore,
    subScores: {
      community: Math.round(communityScore),
      environmental: Math.round(environmentalScore),
      historical: Math.round(historicalScore),
      healthcare: Math.round(healthcareScore),
    },
    metrics: {
      reports24h,
      reports72h,
      reports7d,
      totalReports,
      peopleAffected7d,
      currentDailyRate,
      baselineDeltaPct,
      activeDaysLast5,
      topSymptoms,
      envHazardsCount7d: env7d.length,
      waterloggingCount7d,
      waterDisruptionCount7d,
      latestReportAt,
    },
    contributingSignals,
    explanation,
  };
}
