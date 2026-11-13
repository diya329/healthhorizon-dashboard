import { NeighbourhoodRiskAssessment, PreventionAction } from '../types/healthshield';

export interface SuggestedActionDraft {
  neighbourhoodId: string;
  neighbourhoodName: string;
  title: string;
  rationale: string;
  priority: 'Routine' | 'Elevated' | 'Urgent';
}

export function generateContextualActions(
  assessment: NeighbourhoodRiskAssessment
): SuggestedActionDraft[] {
  const { neighbourhood, classification, metrics, riskScore } = assessment;
  const actions: SuggestedActionDraft[] = [];

  if (classification === 'Normal' && metrics.envHazardsCount7d === 0) {
    return actions;
  }

  const topSym = metrics.topSymptoms[0]?.category;
  const hasGI = metrics.topSymptoms.some(
    (s) => s.category === 'Diarrhoea' || s.category === 'Vomiting'
  );
  const hasFeverOrVector = metrics.topSymptoms.some(
    (s) => s.category === 'Fever' || s.category === 'Rash / Vector-related'
  );
  const hasRespiratory = metrics.topSymptoms.some((s) => s.category === 'Respiratory');

  if (hasGI && metrics.waterDisruptionCount7d > 0) {
    actions.push({
      neighbourhoodId: neighbourhood.id,
      neighbourhoodName: neighbourhood.name,
      title: 'Verify possible drinking-water contamination with municipal water lab',
      rationale: `Suggested because ${metrics.topSymptoms
        .filter((s) => s.category === 'Diarrhoea' || s.category === 'Vomiting')
        .reduce((a, b) => a + b.count, 0)} GI symptom reports coincide with ${
        metrics.waterDisruptionCount7d
      } water supply/drainage disruption log(s) in ${neighbourhood.name}.`,
      priority: riskScore >= 75 ? 'Urgent' : 'Elevated',
    });
  }

  if (hasFeverOrVector && metrics.waterloggingCount7d > 0) {
    actions.push({
      neighbourhoodId: neighbourhood.id,
      neighbourhoodName: neighbourhood.name,
      title: 'Inspect waterlogging pockets & mosquito breeding sites',
      rationale: `Suggested because febrile/rash reports overlap with ${metrics.waterloggingCount7d} waterlogging or standing-water observation(s) in ${neighbourhood.name}.`,
      priority: riskScore >= 75 ? 'Urgent' : 'Elevated',
    });
  } else if (hasFeverOrVector && metrics.baselineDeltaPct >= 50) {
    actions.push({
      neighbourhoodId: neighbourhood.id,
      neighbourhoodName: neighbourhood.name,
      title: 'Investigate unusual increase in febrile symptom reports',
      rationale: `Suggested because fever reporting is +${metrics.baselineDeltaPct}% above ward historical baseline (${metrics.reports72h} reports in 72h).`,
      priority: riskScore >= 75 ? 'Urgent' : 'Elevated',
    });
  }

  if (hasRespiratory && (classification === 'Watch' || classification === 'Elevated' || classification === 'High priority')) {
    actions.push({
      neighbourhoodId: neighbourhood.id,
      neighbourhoodName: neighbourhood.name,
      title: 'Arrange targeted respiratory hygiene & UPHC triage coordination',
      rationale: `Suggested because ${
        metrics.topSymptoms.find((s) => s.category === 'Respiratory')?.people ?? 0
      } individuals reported respiratory symptoms in ${neighbourhood.name} over the past 7 days.`,
      priority: classification === 'High priority' ? 'Elevated' : 'Routine',
    });
  }

  if (classification === 'High priority') {
    actions.push({
      neighbourhoodId: neighbourhood.id,
      neighbourhoodName: neighbourhood.name,
      title: 'Prioritise Rapid Response Team (RRT) field verification',
      rationale: `Suggested because ${neighbourhood.name} reached High priority anomaly score (${riskScore}/100) across community, environmental, and facility signals.`,
      priority: 'Urgent',
    });
  }

  if (actions.length === 0 && (classification === 'Watch' || classification === 'Elevated')) {
    actions.push({
      neighbourhoodId: neighbourhood.id,
      neighbourhoodName: neighbourhood.name,
      title: `Verify ${topSym ?? 'symptom'} reporting trend with nearby health facilities`,
      rationale: `Suggested because ${neighbourhood.name} crossed ${classification} threshold (${riskScore}/100) requiring verification before escalation.`,
      priority: classification === 'Elevated' ? 'Elevated' : 'Routine',
    });
  }

  return actions;
}

export function mergePreventionActions(
  assessments: NeighbourhoodRiskAssessment[],
  existingActions: PreventionAction[]
): PreventionAction[] {
  const result = [...existingActions];
  const existingKeys = new Set(
    existingActions.map((a) => `${a.neighbourhoodId}::${a.title.toLowerCase()}`)
  );

  for (const assessment of assessments) {
    const drafts = generateContextualActions(assessment);
    for (const draft of drafts) {
      const key = `${draft.neighbourhoodId}::${draft.title.toLowerCase()}`;
      if (!existingKeys.has(key)) {
        existingKeys.add(key);
        result.push({
          id: `act_gen_${draft.neighbourhoodId}_${Math.abs(hashCode(draft.title))}`,
          neighbourhoodId: draft.neighbourhoodId,
          neighbourhoodName: draft.neighbourhoodName,
          title: draft.title,
          rationale: draft.rationale,
          priority: draft.priority,
          status: 'Suggested',
          isSimulated: assessment.neighbourhood.isSimulated,
          createdAt: new Date().toISOString(),
        });
      }
    }
  }

  const priorityRank = { Urgent: 0, Elevated: 1, Routine: 2 };
  return result.sort((a, b) => priorityRank[a.priority] - priorityRank[b.priority]);
}

function hashCode(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (Math.imul(31, h) + str.charCodeAt(i)) | 0;
  }
  return h;
}
