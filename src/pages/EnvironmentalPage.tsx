import React, { useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useHealthShield } from '../context/HealthShieldContext';
import { DailyTrendChart } from '../components/SurveillanceCharts';
import { SimulatedTag } from '../components/StatusBadge';
import { EnvironmentalType } from '../types/healthshield';

const ENV_TYPES: EnvironmentalType[] = [
  'Waterlogging',
  'Water Supply Disruption',
  'Drainage Overflow',
  'Standing Water',
  'Heat Stress',
];

export const EnvironmentalPage: React.FC = () => {
  const {
    neighbourhoods,
    environmental,
    reports,
    weather,
    weatherLoading,
    refreshWeather,
    addEnvironmentalObservation,
  } = useHealthShield();

  const [nbId, setNbId] = useState(neighbourhoods[0]?.id ?? 'nb_khajrana');
  const [type, setType] = useState<EnvironmentalType>('Waterlogging');
  const [severity, setSeverity] = useState<'Low' | 'Moderate' | 'High'>('Moderate');
  const [rainfallMm24h, setRainfallMm24h] = useState<number>(
    weather?.current.precipitationMm ?? 24.5
  );
  const [temperatureC, setTemperatureC] = useState<number>(
    weather?.current.temperatureC ?? 28.5
  );
  const [notes, setNotes] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const activeNbId = neighbourhoods.some((n) => n.id === nbId)
    ? nbId
    : (neighbourhoods[0]?.id ?? nbId);

  const handleLogEnv = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await addEnvironmentalObservation({
      neighbourhoodId: activeNbId,
      type,
      severity,
      rainfallMm24h,
      temperatureC,
      notes,
    });
    setFeedback(res.message);
    if (res.ok) setNotes('');
  };

  // Combine 7-day weather daily precipitation with community reports to inspect temporal co-occurrence
  const correlationSeries = useMemo(() => {
    const dailyWeather = weather?.daily ?? [];
    if (dailyWeather.length === 0) return [];
    const totalBaseline = neighbourhoods.reduce((s, n) => s + n.baselineDailyReports, 0);

    return dailyWeather.map((d) => {
      const dayReports = reports.filter((r) => r.submittedAt.slice(0, 10) === d.date);
      return {
        label: new Date(d.date).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' }),
        reports: dayReports.length,
        peopleAffected: dayReports.reduce((acc, r) => acc + r.peopleAffected, 0),
        baseline: Number((totalBaseline * 0.4).toFixed(1)),
        rainfallMm: d.precipitationMm,
      };
    });
  }, [neighbourhoods, reports, weather]);

  return (
    <div className="space-y-6">
      {/* Live Open-Meteo Telemetry Strip */}
      <section className="bg-white border border-[#DDE2DC] rounded-[4px] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm font-semibold text-[#252D2A]">
                Indore Meteorological Telemetry
              </h2>
              <span
                className={`px-2 py-0.5 text-[11px] font-mono border rounded-[2px] ${
                  weather?.source === 'open-meteo-live'
                    ? 'bg-[#EEF4F2] text-[#1F635B] border-[#BED9D3]'
                    : 'bg-[#FBF4E7] text-[#8F6118] border-[#E6CF9F]'
                }`}
              >
                {weather?.source === 'open-meteo-live'
                  ? 'LIVE WEATHER API (OPEN-METEO)'
                  : 'SIMULATED FALLBACK WEATHER (API UNAVAILABLE)'}
              </span>
            </div>
            <div className="text-xs text-[#5A6560] mt-0.5">
              {weather?.locationLabel ?? 'Fetching Indore coordinates (22.72°N, 75.86°E)...'}
              {weather?.error ? ` · Fallback reason: ${weather.error}` : ''}
            </div>
          </div>

          <button
            type="button"
            onClick={refreshWeather}
            disabled={weatherLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-[#CED4CC] hover:bg-[#F5F6F3] text-[#252D2A] rounded-[3px] cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${weatherLoading ? 'animate-spin' : ''}`} />
            {weatherLoading ? 'Refreshing...' : 'Refresh Live Weather'}
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
          <div className="p-3 bg-[#FAFBF9] border border-[#E4E8E2] rounded-[3px]">
            <div className="text-xs text-[#5A6560]">Temperature</div>
            <div className="font-mono text-xl font-semibold text-[#252D2A] mt-0.5">
              {weather ? `${weather.current.temperatureC}°C` : '—'}
            </div>
          </div>
          <div className="p-3 bg-[#FAFBF9] border border-[#E4E8E2] rounded-[3px]">
            <div className="text-xs text-[#5A6560]">Relative Humidity</div>
            <div className="font-mono text-xl font-semibold text-[#252D2A] mt-0.5">
              {weather ? `${weather.current.humidityPct}%` : '—'}
            </div>
          </div>
          <div className="p-3 bg-[#FAFBF9] border border-[#E4E8E2] rounded-[3px]">
            <div className="text-xs text-[#5A6560]">Current Precipitation</div>
            <div className="font-mono text-xl font-semibold text-[#267A70] mt-0.5">
              {weather ? `${weather.current.precipitationMm} mm` : '—'}
            </div>
          </div>
          <div className="p-3 bg-[#FAFBF9] border border-[#E4E8E2] rounded-[3px]">
            <div className="text-xs text-[#5A6560]">Observed Condition</div>
            <div className="text-sm font-medium text-[#252D2A] mt-1.5">
              {weather?.current.conditionLabel ?? 'Loading...'}
            </div>
          </div>
        </div>
      </section>

      {/* Environmental & Community Symptom Temporal Correlation */}
      <section className="bg-white border border-[#DDE2DC] rounded-[4px] p-4 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#252D2A]">
              Rainfall & Community Symptom Reporting Temporal View (7 Days)
            </h2>
            <p className="text-xs text-[#5A6560]">
              Shows temporal alignment between meteorological rainfall and ward symptom reports.
              Environmental correlation supports field prioritisation and does not imply clinical
              causation.
            </p>
          </div>
        </div>
        <DailyTrendChart data={correlationSeries} showRainfall />
      </section>

      {/* Log Observation Form + Ward Hazard Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleLogEnv}
          className="lg:col-span-5 bg-white border border-[#DDE2DC] rounded-[4px] p-4 space-y-3 text-xs"
        >
          <div className="border-b border-[#ECEFE9] pb-2.5">
            <h3 className="text-sm font-semibold text-[#252D2A]">
              Log Neighbourhood Environmental Observation
            </h3>
            <p className="text-[#5A6560] mt-0.5">
              Record field waterlogging, supply interruptions, or drainage overflow to update ward
              risk scores and map markers.
            </p>
          </div>

          {feedback && (
            <div className="p-2.5 bg-[#EEF4F2] border border-[#BED9D3] rounded-[3px] text-[#173C35] font-medium">
              {feedback}
            </div>
          )}

          <div>
            <label className="block font-medium text-[#252D2A] mb-1">Neighbourhood</label>
            <select
              value={activeNbId}
              onChange={(e) => setNbId(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-[#CED4CC] rounded-[3px] text-sm"
            >
              {neighbourhoods.map((nb) => (
                <option key={nb.id} value={nb.id}>
                  {nb.name} ({nb.wardCode})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-[#252D2A] mb-1">Signal Type</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as EnvironmentalType)}
                className="w-full px-3 py-2 bg-white border border-[#CED4CC] rounded-[3px] text-sm"
              >
                {ENV_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-[#252D2A] mb-1">Severity</label>
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value as 'Low' | 'Moderate' | 'High')}
                className="w-full px-3 py-2 bg-white border border-[#CED4CC] rounded-[3px] text-sm"
              >
                <option value="Low">Low</option>
                <option value="Moderate">Moderate</option>
                <option value="High">High</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-[#252D2A] mb-1">24h Rainfall (mm)</label>
              <input
                type="number"
                step="0.1"
                min={0}
                max={1000}
                value={rainfallMm24h}
                onChange={(e) => setRainfallMm24h(Number(e.target.value))}
                className="w-full px-3 py-2 bg-white border border-[#CED4CC] rounded-[3px] text-sm font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-[#252D2A] mb-1">Temperature (°C)</label>
              <input
                type="number"
                step="0.1"
                min={-10}
                max={60}
                value={temperatureC}
                onChange={(e) => setTemperatureC(Number(e.target.value))}
                className="w-full px-3 py-2 bg-white border border-[#CED4CC] rounded-[3px] text-sm font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-[#252D2A] mb-1">Field Notes</label>
            <textarea
              rows={2}
              maxLength={400}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Location of waterlogging, damaged pipeline, or drainage issue..."
              className="w-full px-3 py-2 bg-white border border-[#CED4CC] rounded-[3px] text-sm"
            />
          </div>

          <button
            type="submit"
            className="w-full py-2 px-4 bg-[#173C35] hover:bg-[#1E4E45] text-white font-medium rounded-[3px] text-sm cursor-pointer"
          >
            Record Environmental Signal
          </button>
        </form>

        <div className="lg:col-span-7 bg-white border border-[#DDE2DC] rounded-[4px] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#DDE2DC] flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#252D2A]">
              Active Ward Environmental Observations ({environmental.length})
            </h3>
          </div>
          <div className="divide-y divide-[#ECEFE9] max-h-[500px] overflow-y-auto">
            {environmental.map((env) => (
              <div key={env.id} className="p-3.5 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-[#252D2A]">{env.neighbourhoodName}</span>
                    <span className="text-[#5A6560]">·</span>
                    <span className="font-medium text-[#267A70]">{env.type}</span>
                    <span className="text-[#5A6560]">·</span>
                    <span
                      className={`font-mono font-medium ${
                        env.severity === 'High'
                          ? 'text-[#C94B45]'
                          : env.severity === 'Moderate'
                            ? 'text-[#C18A32]'
                            : 'text-[#5A6560]'
                      }`}
                    >
                      {env.severity} severity
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <SimulatedTag simulated={env.isSimulated} />
                    <span className="font-mono text-[11px] text-[#5A6560]">
                      {new Date(env.observedAt).toLocaleDateString('en-IN')}
                    </span>
                  </div>
                </div>
                <div className="font-mono text-[11px] text-[#5A6560]">
                  Rainfall: {env.rainfallMm24h}mm · Temp: {env.temperatureC}°C
                </div>
                <p className="text-[#252D2A]">{env.notes}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
