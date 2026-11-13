import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Zap } from 'lucide-react';
import { useHealthShield } from '../context/HealthShieldContext';
import { SimulatedTag } from '../components/StatusBadge';
import { SymptomCategory } from '../types/healthshield';

const SYMPTOM_CATEGORIES: SymptomCategory[] = [
  'Fever',
  'Diarrhoea',
  'Vomiting',
  'Respiratory',
  'Rash / Vector-related',
  'Other Cluster',
];

const ENV_OBSERVATIONS = [
  'None',
  'Waterlogging',
  'Water Supply Disruption',
  'Drainage Overflow',
  'Standing Water',
  'Odour / Discoloured Water',
];

export const ReportsPage: React.FC = () => {
  const navigate = useNavigate();
  const { neighbourhoods, reports, submitCommunityReport, simulateClusterSpike } =
    useHealthShield();

  const today = new Date().toISOString().slice(0, 10);

  const [neighbourhoodId, setNeighbourhoodId] = useState(
    neighbourhoods[0]?.id ?? 'nb_khajrana'
  );
  const [approxLocation, setApproxLocation] = useState('');
  const [symptomCategory, setSymptomCategory] = useState<SymptomCategory>('Fever');
  const [peopleAffected, setPeopleAffected] = useState<number>(2);
  const [onsetDate, setOnsetDate] = useState<string>(today);
  const [environmentalObservation, setEnvironmentalObservation] = useState('None');
  const [description, setDescription] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    message: string;
    newScore?: number;
  } | null>(null);

  // Filters for ledger
  const [filterNb, setFilterNb] = useState('all');
  const [filterSymptom, setFilterSymptom] = useState('all');
  const [spikeNb, setSpikeNb] = useState(
    neighbourhoods.find((n) => n.name.includes('Vijay Nagar'))?.id ??
      neighbourhoods[0]?.id ??
      'nb_vijay_nagar'
  );
  const [spikeSymptom, setSpikeSymptom] = useState<SymptomCategory>('Fever');

  const activeNeighbourhoodId = neighbourhoods.some((n) => n.id === neighbourhoodId)
    ? neighbourhoodId
    : (neighbourhoods[0]?.id ?? neighbourhoodId);
  const activeSpikeNb = neighbourhoods.some((n) => n.id === spikeNb)
    ? spikeNb
    : (neighbourhoods.find((n) => n.name.includes('Vijay Nagar'))?.id ??
      neighbourhoods[0]?.id ??
      spikeNb);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);

    const res = await submitCommunityReport({
      neighbourhoodId: activeNeighbourhoodId,
      approxLocation,
      symptomCategory,
      peopleAffected: Number(peopleAffected),
      onsetDate,
      environmentalObservation,
      description,
    });

    setFeedback(res);
    if (res.ok) {
      setApproxLocation('');
      setDescription('');
      setPeopleAffected(1);
    }
    setSubmitting(false);
  };

  const handleSimulateSpike = async () => {
    const msg = await simulateClusterSpike(activeSpikeNb, spikeSymptom);
    setFeedback({ ok: true, message: msg });
  };

  const filteredReports = useMemo(() => {
    return reports.filter((r) => {
      if (filterNb !== 'all' && r.neighbourhoodId !== filterNb) return false;
      if (filterSymptom !== 'all' && r.symptomCategory !== filterSymptom) return false;
      return true;
    });
  }, [filterNb, filterSymptom, reports]);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Anonymous Community Reporting Form */}
        <div className="lg:col-span-5 bg-white border border-[#DDE2DC] rounded-[4px] p-5 space-y-4">
          <div className="border-b border-[#ECEFE9] pb-3">
            <h2 className="text-base font-semibold text-[#252D2A]">
              Anonymous Community Symptom Report
            </h2>
            <p className="text-xs text-[#5A6560] mt-1">
              No personal identity, phone number, or email is collected. Submitting immediately
              updates the Indore map, dashboard KPIs, and neighbourhood anomaly score.
            </p>
          </div>

          {feedback && (
            <div
              className={`p-3 rounded-[3px] border text-xs flex items-start gap-2 ${
                feedback.ok
                  ? 'bg-[#EEF4F2] border-[#BED9D3] text-[#173C35]'
                  : 'bg-[#FBECEB] border-[#E8BFBC] text-[#A23530]'
              }`}
            >
              {feedback.ok ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#267A70]" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#C94B45]" />
              )}
              <div className="space-y-1">
                <div className="font-medium">{feedback.message}</div>
                {feedback.ok && (
                  <div className="flex items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => navigate('/map')}
                      className="underline font-medium cursor-pointer"
                    >
                      Inspect on Map
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('/risk-intelligence')}
                      className="underline font-medium cursor-pointer"
                    >
                      View Anomaly Breakdown
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
            <div>
              <label className="block font-medium text-[#252D2A] mb-1">
                Reporter&apos;s Neighbourhood (Indore)
              </label>
              <select
                value={activeNeighbourhoodId}
                onChange={(e) => setNeighbourhoodId(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-[#CED4CC] rounded-[3px] text-sm focus:outline-none focus:border-[#267A70]"
              >
                {neighbourhoods.map((nb) => (
                  <option key={nb.id} value={nb.id}>
                    {nb.name} ({nb.wardCode} · {nb.zone})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-medium text-[#252D2A] mb-1">
                Approximate Location (Street, sector, or landmark — no house numbers or PII)
              </label>
              <input
                type="text"
                required
                minLength={3}
                maxLength={160}
                value={approxLocation}
                onChange={(e) => setApproxLocation(e.target.value)}
                placeholder="e.g. Near Kushwah Nagar Main Road, Lane 4"
                className="w-full px-3 py-2 bg-white border border-[#CED4CC] rounded-[3px] text-sm focus:outline-none focus:border-[#267A70]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-[#252D2A] mb-1">Symptom Category</label>
                <select
                  value={symptomCategory}
                  onChange={(e) => setSymptomCategory(e.target.value as SymptomCategory)}
                  className="w-full px-3 py-2 bg-white border border-[#CED4CC] rounded-[3px] text-sm focus:outline-none focus:border-[#267A70]"
                >
                  {SYMPTOM_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-medium text-[#252D2A] mb-1">
                  Number of People Affected
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  max={500}
                  value={peopleAffected}
                  onChange={(e) => setPeopleAffected(Math.max(1, parseInt(e.target.value, 10) || 1))}
                  className="w-full px-3 py-2 bg-white border border-[#CED4CC] rounded-[3px] text-sm font-mono focus:outline-none focus:border-[#267A70]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-[#252D2A] mb-1">
                  Date Symptoms Started
                </label>
                <input
                  type="date"
                  required
                  max={today}
                  value={onsetDate}
                  onChange={(e) => setOnsetDate(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-[#CED4CC] rounded-[3px] text-sm font-mono focus:outline-none focus:border-[#267A70]"
                />
              </div>

              <div>
                <label className="block font-medium text-[#252D2A] mb-1">
                  Environmental Observation (Optional)
                </label>
                <select
                  value={environmentalObservation}
                  onChange={(e) => setEnvironmentalObservation(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-[#CED4CC] rounded-[3px] text-sm focus:outline-none focus:border-[#267A70]"
                >
                  {ENV_OBSERVATIONS.map((obs) => (
                    <option key={obs} value={obs}>
                      {obs}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block font-medium text-[#252D2A] mb-1">
                Optional Description (Max 400 chars · Do not enter names or phone numbers)
              </label>
              <textarea
                rows={3}
                maxLength={400}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Brief summary of symptom pattern or local water/drainage context..."
                className="w-full px-3 py-2 bg-white border border-[#CED4CC] rounded-[3px] text-sm focus:outline-none focus:border-[#267A70]"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 bg-[#173C35] hover:bg-[#1E4E45] text-white text-sm font-medium rounded-[3px] transition-colors cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Submitting & Recalculating...' : 'Submit Anonymous Report'}
            </button>
          </form>

          {/* Step 6 Presentation Helper: Simulate Symptom Spike */}
          <div className="pt-4 border-t border-[#ECEFE9] space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#252D2A]">
              <Zap className="w-3.5 h-3.5 text-[#C18A32]" />
              Demonstration Helper: Simulate Symptom Surge
            </div>
            <p className="text-[11px] text-[#5A6560]">
              For live presentations (Step 6), inject 3 clustered reports in a baseline ward to
              demonstrate real-time anomaly detection and alert generation.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={activeSpikeNb}
                onChange={(e) => setSpikeNb(e.target.value)}
                className="flex-1 min-w-[140px] px-2.5 py-1.5 text-xs bg-[#FAFBF9] border border-[#CED4CC] rounded-[3px]"
              >
                {neighbourhoods.map((nb) => (
                  <option key={nb.id} value={nb.id}>
                    {nb.name}
                  </option>
                ))}
              </select>
              <select
                value={spikeSymptom}
                onChange={(e) => setSpikeSymptom(e.target.value as SymptomCategory)}
                className="px-2.5 py-1.5 text-xs bg-[#FAFBF9] border border-[#CED4CC] rounded-[3px]"
              >
                {SYMPTOM_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleSimulateSpike}
                className="px-3 py-1.5 text-xs font-medium bg-[#C18A32] hover:bg-[#A87628] text-white rounded-[3px] cursor-pointer whitespace-nowrap"
              >
                Simulate Spike
              </button>
            </div>
          </div>
        </div>

        {/* Right: Community Reports Ledger */}
        <div className="lg:col-span-7 bg-white border border-[#DDE2DC] rounded-[4px] overflow-hidden">
          <div className="p-4 border-b border-[#DDE2DC] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#252D2A]">
                Anonymized Community Reports Ledger ({filteredReports.length})
              </h2>
              <div className="text-xs text-[#5A6560]">
                Chronological stream of ward-level reports without personal identifiers
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                value={filterNb}
                onChange={(e) => setFilterNb(e.target.value)}
                className="px-2.5 py-1.5 bg-[#FAFBF9] border border-[#CED4CC] rounded-[3px]"
              >
                <option value="all">All Wards</option>
                {neighbourhoods.map((nb) => (
                  <option key={nb.id} value={nb.id}>
                    {nb.name}
                  </option>
                ))}
              </select>
              <select
                value={filterSymptom}
                onChange={(e) => setFilterSymptom(e.target.value)}
                className="px-2.5 py-1.5 bg-[#FAFBF9] border border-[#CED4CC] rounded-[3px]"
              >
                <option value="all">All Symptoms</option>
                {SYMPTOM_CATEGORIES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="divide-y divide-[#ECEFE9] max-h-[680px] overflow-y-auto">
            {filteredReports.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#5A6560]">
                No reports match the current filters.
              </div>
            ) : (
              filteredReports.map((rep) => (
                <div key={rep.id} className="p-3.5 text-xs hover:bg-[#FAFBF9] space-y-1.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-[#252D2A]">{rep.neighbourhoodName}</span>
                      <span className="text-[#5A6560]">·</span>
                      <span className="font-medium text-[#267A70]">{rep.symptomCategory}</span>
                      <span className="text-[#5A6560]">·</span>
                      <span className="font-mono text-[#252D2A]">
                        {rep.peopleAffected} person(s)
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <SimulatedTag simulated={rep.isSimulated} />
                      <span className="font-mono text-[11px] text-[#5A6560]">
                        {new Date(rep.submittedAt).toLocaleString('en-IN', {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  </div>
                  <div className="text-[#5A6560]">
                    Area: {rep.approxLocation} · Onset: <span className="font-mono">{rep.onsetDate}</span>
                    {rep.environmentalObservation !== 'None' && (
                      <> · Environmental: <strong>{rep.environmentalObservation}</strong></>
                    )}
                  </div>
                  {rep.description && <p className="text-[#252D2A]">{rep.description}</p>}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
