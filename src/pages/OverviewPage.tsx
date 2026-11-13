import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { useHealthShield } from '../context/HealthShieldContext';
import { DailyTrendChart, HorizontalBarChart } from '../components/SurveillanceCharts';
import { AlertStatusBadge, RiskBadge, SimulatedTag } from '../components/StatusBadge';
import { SymptomCategory } from '../types/healthshield';

export const OverviewPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    reports,
    alerts,
    assessments,
    environmental,
    weather,
    setSelectedNeighbourhoodId,
    mlStatus,
    mlError,
    refreshMlPredictions,
    colabDemoActive,
  } = useHealthShield();

  const kpis = useMemo(() => {
    const now = Date.now();
    const reports24h = reports.filter(
      (r) => now - new Date(r.submittedAt).getTime() <= 24 * 3600 * 1000
    ).length;

    const activeAlerts = alerts.filter(
      (a) => a.status !== 'Resolved' && a.status !== 'Dismissed'
    );
    const awaitingVerification = alerts.filter(
      (a) => a.status === 'New' || a.status === 'Under Review'
    ).length;
    const investigationAreas = assessments.filter(
      (a) => a.classification === 'Elevated' || a.classification === 'High priority'
    ).length;
    const activeEnvSignals = environmental.filter(
      (e) => now - new Date(e.observedAt).getTime() <= 7 * 24 * 3600 * 1000
    ).length;

    return {
      totalReports: reports.length,
      reports24h,
      activeAlertsCount: activeAlerts.length,
      investigationAreas,
      activeEnvSignals,
      awaitingVerification,
    };
  }, [alerts, assessments, environmental, reports]);

  // 14-day daily trend derived from live reports + city baseline
  const dailyTrendData = useMemo(() => {
    const cityBaseline = assessments.reduce(
      (sum, a) => sum + a.neighbourhood.baselineDailyReports,
      0
    );
    const days = 10;
    const result = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400 * 1000);
      const dateKey = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' });
      const dayReports = reports.filter((r) => r.submittedAt.slice(0, 10) === dateKey);
      result.push({
        label,
        reports: dayReports.length,
        peopleAffected: dayReports.reduce((acc, r) => acc + r.peopleAffected, 0),
        baseline: Number((cityBaseline * 0.4).toFixed(1)),
      });
    }
    return result;
  }, [assessments, reports]);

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
      const matching = assessments.filter((a) => a.classification === item.label);
      return {
        label: item.label,
        value: matching.length,
        secondaryLabel: `${matching.length} ward(s)`,
        color: item.color,
      };
    });
  }, [assessments]);

  const symptomDistribution = useMemo(() => {
    const counts = new Map<SymptomCategory, { count: number; people: number }>();
    for (const r of reports) {
      const prev = counts.get(r.symptomCategory) ?? { count: 0, people: 0 };
      counts.set(r.symptomCategory, {
        count: prev.count + 1,
        people: prev.people + r.peopleAffected,
      });
    }
    return Array.from(counts.entries())
      .map(([label, val]) => ({
        label,
        value: val.count,
        secondaryLabel: `${val.people} affected`,
        color:
          label === 'Diarrhoea' || label === 'Vomiting'
            ? '#C94B45'
            : label === 'Fever'
              ? '#C18A32'
              : '#267A70',
      }))
      .sort((a, b) => b.value - a.value);
  }, [reports]);

  const recentReports = useMemo(
    () =>
      [...reports]
        .sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime())
        .slice(0, 6),
    [reports]
  );

  const recentAlerts = useMemo(
    () =>
      [...alerts]
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
        .slice(0, 5),
    [alerts]
  );

  return (
    <div className="space-y-6">
      {/* Scope & Simulated Data Notice */}
      <div className="bg-white border border-[#DDE2DC] rounded-[4px] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs text-[#5A6560]">
            <span>Indore Municipal Surveillance Command</span>
            <span aria-hidden="true">·</span>
            <span>{assessments.length} Monitored Wards</span>
            <span aria-hidden="true">·</span>
            <span>All baseline figures marked as simulated demonstration data</span>
          </div>
          <p className="text-sm text-[#252D2A] mt-0.5">
            Early-warning triage combining community symptom reports, meteorological telemetry,
            historical baselines, and facility trends. Alerts indicate potential anomalies requiring
            verification.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => navigate('/map')}
            className="px-3 py-1.5 text-xs font-medium bg-white border border-[#CED4CC] hover:bg-[#F5F6F3] text-[#252D2A] rounded-[3px] cursor-pointer whitespace-nowrap"
          >
            Open Live Map
          </button>
            <button
              type="button"
              onClick={() => navigate('/reports')}
              className="px-3 py-1.5 text-xs font-medium bg-[#267A70] hover:bg-[#1F655D] text-white rounded-[3px] cursor-pointer whitespace-nowrap"
            >
              Submit Community Report
            </button>
          </div>
        </div>

      {/* ML API Unavailable Alert (Explicit Error Handling — No Fabricated Values) */}
      {mlStatus === 'unavailable' && mlError && (
        <div className="bg-[#FBECEB] border border-[#E8BFBC] rounded-[4px] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[#A23530]">
          <div>
            <strong>ML Prediction API Unavailable:</strong> {mlError} Rule-based baseline indicators
            remain visible below, and no fabricated ML predictions are substituted.
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => refreshMlPredictions()}
              className="px-2.5 py-1 bg-white border border-[#E8BFBC] rounded-[3px] font-medium cursor-pointer"
            >
              Retry ML API
            </button>
            <button
              type="button"
              onClick={() => navigate('/settings')}
              className="px-2.5 py-1 bg-[#173C35] text-white rounded-[3px] font-medium cursor-pointer"
            >
              Configure Backend
            </button>
          </div>
        </div>
      )}

      {colabDemoActive && (
        <div className="bg-[#FBF4E7] border border-[#E6CF9F] rounded-[4px] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#6D4910]">
          <span>
            <strong>SYNTHETIC COLAB DEMONSTRATION MODE ACTIVE:</strong> Neighbourhood inputs are
            currently populated from your Colab synthetic demonstration dataset (
            <code className="font-mono">healthshield_sample_data.csv</code>).
          </span>
          <button
            type="button"
            onClick={() => navigate('/risk-intelligence')}
            className="underline font-medium cursor-pointer"
          >
            Inspect ML Workspace
          </button>
        </div>
      )}

      {/* 6 Command KPIs */}
      <section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3" aria-label="Key Surveillance Indicators">
        <div className="bg-white border border-[#DDE2DC] rounded-[4px] p-3.5">
          <div className="text-xs text-[#5A6560]">Total community reports</div>
          <div className="mt-1.5 text-2xl font-mono font-semibold text-[#252D2A]">
            {kpis.totalReports}
          </div>
          <div className="mt-1 text-[11px] font-mono text-[#5A6560]">
            Across {assessments.length} wards
          </div>
        </div>

        <div className="bg-white border border-[#DDE2DC] rounded-[4px] p-3.5">
          <div className="text-xs text-[#5A6560]">Reports in last 24h</div>
          <div className="mt-1.5 text-2xl font-mono font-semibold text-[#267A70]">
            {kpis.reports24h}
          </div>
          <div className="mt-1 text-[11px] font-mono text-[#5A6560]">Rolling 24h window</div>
        </div>

        <div className="bg-white border border-[#DDE2DC] rounded-[4px] p-3.5">
          <div className="text-xs text-[#5A6560]">Active ward alerts</div>
          <div className="mt-1.5 text-2xl font-mono font-semibold text-[#C94B45]">
            {kpis.activeAlertsCount}
          </div>
          <div className="mt-1 text-[11px] font-mono text-[#5A6560]">Open triage queue</div>
        </div>

        <div className="bg-white border border-[#DDE2DC] rounded-[4px] p-3.5">
          <div className="text-xs text-[#5A6560]">Areas needing investigation</div>
          <div className="mt-1.5 text-2xl font-mono font-semibold text-[#C18A32]">
            {kpis.investigationAreas}
          </div>
          <div className="mt-1 text-[11px] font-mono text-[#5A6560]">Elevated / High priority</div>
        </div>

        <div className="bg-white border border-[#DDE2DC] rounded-[4px] p-3.5">
          <div className="text-xs text-[#5A6560]">Alerts awaiting verification</div>
          <div className="mt-1.5 text-2xl font-mono font-semibold text-[#252D2A]">
            {kpis.awaitingVerification}
          </div>
          <div className="mt-1 text-[11px] font-mono text-[#5A6560]">New or Under Review</div>
        </div>

        <div className="bg-white border border-[#DDE2DC] rounded-[4px] p-3.5">
          <div className="text-xs text-[#5A6560]">Environmental risk signals</div>
          <div className="mt-1.5 text-2xl font-mono font-semibold text-[#252D2A]">
            {kpis.activeEnvSignals}
          </div>
          <div className="mt-1 text-[11px] font-mono text-[#5A6560]">
            {weather
              ? `${weather.current.temperatureC}°C · ${weather.current.precipitationMm}mm`
              : '7d active logs'}
          </div>
        </div>
      </section>

      {/* Trend Chart, Risk Distribution & Symptom Breakdown */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6 bg-white border border-[#DDE2DC] rounded-[4px] p-4">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="text-sm font-semibold text-[#252D2A]">
                10-Day Community Symptom Reporting Trend
              </h2>
              <div className="text-xs text-[#5A6560]">
                Daily anonymous reports vs expected citywide baseline
              </div>
            </div>
            <SimulatedTag simulated />
          </div>
          <DailyTrendChart data={dailyTrendData} />
        </div>

        <div className="lg:col-span-3 bg-white border border-[#DDE2DC] rounded-[4px] p-4">
          <div className="mb-3">
            <h2 className="text-sm font-semibold text-[#252D2A]">
              Ward Risk Distribution
            </h2>
            <div className="text-xs text-[#5A6560]">
              {mlStatus === 'connected'
                ? 'Live XGBoost + Random Forest classes'
                : 'Rule-based baseline classes'}
            </div>
          </div>
          <HorizontalBarChart items={riskDistribution} unit=" wards" />
        </div>

        <div className="lg:col-span-3 bg-white border border-[#DDE2DC] rounded-[4px] p-4">
          <div className="mb-3">
            <h2 className="text-sm font-semibold text-[#252D2A]">
              Symptom Distribution
            </h2>
            <div className="text-xs text-[#5A6560]">Reports & individuals affected</div>
          </div>
          <HorizontalBarChart items={symptomDistribution} unit=" rpts" />
        </div>
      </section>

      {/* Neighbourhood Risk Ranking Table */}
      <section className="bg-white border border-[#DDE2DC] rounded-[4px] overflow-hidden">
        <div className="px-4 py-3 border-b border-[#DDE2DC] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#252D2A]">
              Neighbourhood Anomaly & Risk Ranking
            </h2>
            <div className="text-xs text-[#5A6560]">
              Ranked by composite 0–100 score across community, environmental, historical, and
              facility signals
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/risk-intelligence')}
            className="text-xs font-medium text-[#267A70] hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            Inspect scoring model
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#FAFBF9] border-b border-[#DDE2DC] text-[#5A6560]">
                <th className="py-2.5 px-4 font-medium">Neighbourhood</th>
                <th className="py-2.5 px-3 font-medium">Zone</th>
                <th className="py-2.5 px-3 font-medium text-right">Score</th>
                <th className="py-2.5 px-3 font-medium">Classification</th>
                <th className="py-2.5 px-3 font-medium text-right">7d Reports</th>
                <th className="py-2.5 px-3 font-medium text-right">Vs Baseline</th>
                <th className="py-2.5 px-3 font-medium">Top Signal</th>
                <th className="py-2.5 px-4 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECEFE9]">
              {assessments.map((a) => (
                <tr key={a.neighbourhood.id} className="hover:bg-[#FAFBF9]">
                  <td className="py-2.5 px-4 font-medium text-[#252D2A]">
                    {a.neighbourhood.name}
                    <span className="ml-2 font-mono text-[11px] text-[#5A6560]">
                      {a.neighbourhood.wardCode}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-[#5A6560]">{a.neighbourhood.zone}</td>
                  <td className="py-2.5 px-3 text-right font-mono font-semibold text-[#252D2A]">
                    {a.riskScore}/100
                    <div className="text-[10px] font-normal text-[#5A6560]">
                      {a.assessmentSource === 'ml-model' ? 'ML Model' : 'Baseline'}
                    </div>
                  </td>
                  <td className="py-2.5 px-3">
                    <RiskBadge classification={a.classification} />
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono text-[#252D2A]">
                    {a.metrics.reports7d}
                  </td>
                  <td
                    className={`py-2.5 px-3 text-right font-mono ${
                      a.metrics.baselineDeltaPct >= 50
                        ? 'text-[#C94B45] font-semibold'
                        : 'text-[#5A6560]'
                    }`}
                  >
                    {a.metrics.baselineDeltaPct >= 0 ? '+' : ''}
                    {a.metrics.baselineDeltaPct}%
                  </td>
                  <td className="py-2.5 px-3 text-[#5A6560]">
                    {a.metrics.topSymptoms[0]?.category ?? 'Routine baseline'}
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedNeighbourhoodId(a.neighbourhood.id);
                        navigate('/map');
                      }}
                      className="text-xs font-medium text-[#267A70] hover:underline cursor-pointer whitespace-nowrap"
                    >
                      Inspect on map
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Recent Community Reports & Recent Investigation Activity */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-[#DDE2DC] rounded-[4px] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#DDE2DC] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#252D2A]">Recent Community Reports</h2>
            <button
              type="button"
              onClick={() => navigate('/reports')}
              className="text-xs font-medium text-[#267A70] hover:underline cursor-pointer"
            >
              View all
            </button>
          </div>
          <div className="divide-y divide-[#ECEFE9]">
            {recentReports.map((rep) => (
              <div key={rep.id} className="px-4 py-2.5 text-xs flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium text-[#252D2A]">{rep.neighbourhoodName}</span>
                    <span className="text-[#5A6560]">·</span>
                    <span className="text-[#252D2A]">{rep.symptomCategory}</span>
                    <span className="text-[#5A6560]">·</span>
                    <span className="font-mono text-[#5A6560]">{rep.peopleAffected} affected</span>
                  </div>
                  <div className="text-[#5A6560] truncate mt-0.5">
                    {rep.approxLocation}
                    {rep.environmentalObservation !== 'None'
                      ? ` · Env: ${rep.environmentalObservation}`
                      : ''}
                  </div>
                </div>
                <div className="text-right shrink-0 space-y-1">
                  <div className="font-mono text-[11px] text-[#5A6560]">
                    {new Date(rep.submittedAt).toLocaleString('en-IN', {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </div>
                  <SimulatedTag simulated={rep.isSimulated} />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-[#DDE2DC] rounded-[4px] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#DDE2DC] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#252D2A]">Recent Investigation Activity</h2>
            <button
              type="button"
              onClick={() => navigate('/alerts')}
              className="text-xs font-medium text-[#267A70] hover:underline cursor-pointer"
            >
              Manage alerts
            </button>
          </div>
          <div className="divide-y divide-[#ECEFE9]">
            {recentAlerts.length === 0 ? (
              <div className="p-6 text-xs text-center text-[#5A6560]">
                No alerts generated yet.
              </div>
            ) : (
              recentAlerts.map((alt) => (
                <div
                  key={alt.id}
                  className="px-4 py-3 text-xs flex items-start justify-between gap-3 hover:bg-[#FAFBF9]"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-semibold text-[#252D2A]">
                        {alt.alertCode}
                      </span>
                      <span className="text-[#5A6560]">·</span>
                      <span className="font-medium text-[#252D2A]">{alt.neighbourhoodName}</span>
                      <span className="font-mono text-[#5A6560]">Score {alt.riskScore}</span>
                    </div>
                    <div className="text-[#5A6560]">
                      Officer: {alt.assignedOfficer} ·{' '}
                      {alt.outcomeSummary
                        ? `Outcome: ${alt.outcomeSummary}`
                        : alt.investigationNotes[alt.investigationNotes.length - 1]?.note}
                    </div>
                  </div>
                  <div className="shrink-0 flex flex-col items-end gap-1">
                    <AlertStatusBadge status={alt.status} />
                    <button
                      type="button"
                      onClick={() => navigate('/alerts')}
                      className="text-[11px] font-medium text-[#267A70] hover:underline cursor-pointer"
                    >
                      Open
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
