import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { useHealthShield } from '../context/HealthShieldContext';
import { DailyTrendChart, HorizontalBarChart } from '../components/SurveillanceCharts';
import { AlertStatusBadge, RiskBadge } from '../components/StatusBadge';
import { RiskClassification, SymptomCategory } from '../types/healthshield';

const SYMPTOMS: SymptomCategory[] = [
  'Fever',
  'Diarrhoea',
  'Vomiting',
  'Respiratory',
  'Rash / Vector-related',
  'Other Cluster',
];

const CLASSIFICATIONS: RiskClassification[] = [
  'Normal',
  'Watch',
  'Elevated',
  'High priority',
];

export const AnalyticsPage: React.FC = () => {
  const { neighbourhoods, reports, assessments, alerts, environmental } = useHealthShield();

  const [dateRangeDays, setDateRangeDays] = useState<7 | 14 | 30>(14);
  const [nbFilter, setNbFilter] = useState<string>('all');
  const [symptomFilter, setSymptomFilter] = useState<'all' | SymptomCategory>('all');
  const [classFilter, setClassFilter] = useState<'all' | RiskClassification>('all');

  const allowedNbIds = useMemo(() => {
    return new Set(
      assessments
        .filter((a) => {
          if (nbFilter !== 'all' && a.neighbourhood.id !== nbFilter) return false;
          if (classFilter !== 'all' && a.classification !== classFilter) return false;
          return true;
        })
        .map((a) => a.neighbourhood.id)
    );
  }, [assessments, classFilter, nbFilter]);

  const filteredReports = useMemo(() => {
    const cutoff = Date.now() - dateRangeDays * 86400 * 1000;
    return reports.filter((r) => {
      if (new Date(r.submittedAt).getTime() < cutoff) return false;
      if (!allowedNbIds.has(r.neighbourhoodId)) return false;
      if (symptomFilter !== 'all' && r.symptomCategory !== symptomFilter) return false;
      return true;
    });
  }, [allowedNbIds, dateRangeDays, reports, symptomFilter]);

  const filteredAlerts = useMemo(() => {
    const cutoff = Date.now() - dateRangeDays * 86400 * 1000;
    return alerts.filter((a) => {
      if (new Date(a.alertDate).getTime() < cutoff) return false;
      if (nbFilter !== 'all' && a.neighbourhoodId !== nbFilter) return false;
      if (classFilter !== 'all' && a.classification !== classFilter) return false;
      return true;
    });
  }, [alerts, classFilter, dateRangeDays, nbFilter]);

  // Daily trend chart data derived from filteredReports
  const dailyTrend = useMemo(() => {
    const days = Math.min(dateRangeDays, 14);
    const baselineSum = assessments
      .filter((a) => allowedNbIds.has(a.neighbourhood.id))
      .reduce((sum, a) => sum + a.neighbourhood.baselineDailyReports, 0);

    const series = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400 * 1000);
      const dateKey = d.toISOString().slice(0, 10);
      const dayReps = filteredReports.filter((r) => r.submittedAt.slice(0, 10) === dateKey);
      series.push({
        label: d.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' }),
        reports: dayReps.length,
        peopleAffected: dayReps.reduce((acc, r) => acc + r.peopleAffected, 0),
        baseline: Number((baselineSum * 0.4).toFixed(1)),
      });
    }
    return series;
  }, [allowedNbIds, assessments, dateRangeDays, filteredReports]);

  // Weekly vs Prior-Week Comparison
  const weekComparison = useMemo(() => {
    const now = Date.now();
    const ms7d = 7 * 86400 * 1000;
    const thisWeek = filteredReports.filter(
      (r) => now - new Date(r.submittedAt).getTime() <= ms7d
    ).length;
    const prevWeek = filteredReports.filter((r) => {
      const age = now - new Date(r.submittedAt).getTime();
      return age > ms7d && age <= 2 * ms7d;
    }).length;
    const deltaPct =
      prevWeek === 0 ? (thisWeek > 0 ? 100 : 0) : Math.round(((thisWeek - prevWeek) / prevWeek) * 100);
    return { thisWeek, prevWeek, deltaPct };
  }, [filteredReports]);

  // Neighbourhood Comparison Bars
  const neighbourhoodBars = useMemo(() => {
    return assessments
      .filter((a) => allowedNbIds.has(a.neighbourhood.id))
      .map((a) => {
        const count = filteredReports.filter(
          (r) => r.neighbourhoodId === a.neighbourhood.id
        ).length;
        return {
          label: a.neighbourhood.name,
          value: count,
          secondaryValue: Math.round(a.neighbourhood.baselineDailyReports * (dateRangeDays / 3)),
          secondaryLabel: `Score ${a.riskScore}`,
          color:
            a.classification === 'High priority'
              ? '#C94B45'
              : a.classification === 'Elevated'
                ? '#C18A32'
                : '#267A70',
        };
      })
      .sort((a, b) => b.value - a.value);
  }, [allowedNbIds, assessments, dateRangeDays, filteredReports]);

  // Environmental Signal Correlation Summary
  const envCoOccurrence = useMemo(() => {
    const withEnv = filteredReports.filter((r) => r.environmentalObservation !== 'None').length;
    const total = filteredReports.length;
    const pct = total === 0 ? 0 : Math.round((withEnv / total) * 100);
    const wardEnvCounts = assessments
      .filter((a) => allowedNbIds.has(a.neighbourhood.id))
      .map((a) => ({
        label: a.neighbourhood.name,
        value: environmental.filter((e) => e.neighbourhoodId === a.neighbourhood.id).length,
        secondaryLabel: `${a.metrics.reports7d} health rpts`,
        color: '#2C6B8E',
      }))
      .filter((x) => x.value > 0);
    return { withEnv, total, pct, wardEnvCounts };
  }, [allowedNbIds, assessments, environmental, filteredReports]);

  // Investigation Resolution Rate
  const resolutionStats = useMemo(() => {
    const total = filteredAlerts.length;
    const resolvedOrClosed = filteredAlerts.filter(
      (a) => a.status === 'Resolved' || a.status === 'Verified' || a.status === 'Dismissed'
    ).length;
    const inProgress = filteredAlerts.filter(
      (a) => a.status === 'Under Review' || a.status === 'Investigation Started'
    ).length;
    const rate = total === 0 ? 0 : Math.round((resolvedOrClosed / total) * 100);
    return { total, resolvedOrClosed, inProgress, rate };
  }, [filteredAlerts]);

  const handleExportCsv = () => {
    const headers = [
      'ReportID',
      'Neighbourhood',
      'ApproxLocation',
      'SymptomCategory',
      'PeopleAffected',
      'OnsetDate',
      'EnvironmentalObservation',
      'SubmittedAt',
      'Simulated',
    ];
    const rows = filteredReports.map((r) =>
      [
        r.id,
        r.neighbourhoodName,
        `"${r.approxLocation.replace(/"/g, '""')}"`,
        r.symptomCategory,
        r.peopleAffected,
        r.onsetDate,
        `"${r.environmentalObservation}"`,
        r.submittedAt,
        r.isSimulated,
      ].join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `healthhorizon_indore_analytics_${dateRangeDays}d.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Interactive Filter Toolbar */}
      <div className="bg-white border border-[#DDE2DC] rounded-[4px] p-4 flex flex-wrap items-end justify-between gap-4 text-xs">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 flex-1 min-w-[280px]">
          <div>
            <label className="block font-medium text-[#5A6560] mb-1">Date Range</label>
            <select
              value={dateRangeDays}
              onChange={(e) => setDateRangeDays(Number(e.target.value) as 7 | 14 | 30)}
              className="w-full px-2.5 py-1.5 bg-[#FAFBF9] border border-[#CED4CC] rounded-[3px]"
            >
              <option value={7}>Last 7 Days</option>
              <option value={14}>Last 14 Days</option>
              <option value={30}>Last 30 Days</option>
            </select>
          </div>
          <div>
            <label className="block font-medium text-[#5A6560] mb-1">Neighbourhood</label>
            <select
              value={nbFilter}
              onChange={(e) => setNbFilter(e.target.value)}
              className="w-full px-2.5 py-1.5 bg-[#FAFBF9] border border-[#CED4CC] rounded-[3px]"
            >
              <option value="all">All Wards</option>
              {neighbourhoods.map((nb) => (
                <option key={nb.id} value={nb.id}>
                  {nb.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium text-[#5A6560] mb-1">Symptom Category</label>
            <select
              value={symptomFilter}
              onChange={(e) => setSymptomFilter(e.target.value as 'all' | SymptomCategory)}
              className="w-full px-2.5 py-1.5 bg-[#FAFBF9] border border-[#CED4CC] rounded-[3px]"
            >
              <option value="all">All Symptoms</option>
              {SYMPTOMS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium text-[#5A6560] mb-1">Alert Classification</label>
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value as 'all' | RiskClassification)}
              className="w-full px-2.5 py-1.5 bg-[#FAFBF9] border border-[#CED4CC] rounded-[3px]"
            >
              <option value="all">All Classifications</option>
              {CLASSIFICATIONS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#173C35] hover:bg-[#1E4E45] text-white font-medium rounded-[3px] cursor-pointer whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" />
          Export Filtered CSV
        </button>
      </div>

      {/* Summary Analytics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-[#DDE2DC] rounded-[4px] p-3.5">
          <div className="text-xs text-[#5A6560]">Filtered Reports</div>
          <div className="font-mono text-2xl font-semibold text-[#252D2A] mt-1">
            {filteredReports.length}
          </div>
          <div className="text-[11px] font-mono text-[#5A6560] mt-0.5">
            {filteredReports.reduce((a, b) => a + b.peopleAffected, 0)} total affected
          </div>
        </div>
        <div className="bg-white border border-[#DDE2DC] rounded-[4px] p-3.5">
          <div className="text-xs text-[#5A6560]">7d vs Prior-Week Delta</div>
          <div className="font-mono text-2xl font-semibold text-[#267A70] mt-1">
            {weekComparison.deltaPct >= 0 ? '+' : ''}
            {weekComparison.deltaPct}%
          </div>
          <div className="text-[11px] font-mono text-[#5A6560] mt-0.5">
            {weekComparison.thisWeek} this wk vs {weekComparison.prevWeek} prior wk
          </div>
        </div>
        <div className="bg-white border border-[#DDE2DC] rounded-[4px] p-3.5">
          <div className="text-xs text-[#5A6560]">Environmental Co-Occurrence</div>
          <div className="font-mono text-2xl font-semibold text-[#252D2A] mt-1">
            {envCoOccurrence.pct}%
          </div>
          <div className="text-[11px] font-mono text-[#5A6560] mt-0.5">
            {envCoOccurrence.withEnv}/{envCoOccurrence.total} reports cite env hazard
          </div>
        </div>
        <div className="bg-white border border-[#DDE2DC] rounded-[4px] p-3.5">
          <div className="text-xs text-[#5A6560]">Investigation Resolution Rate</div>
          <div className="font-mono text-2xl font-semibold text-[#252D2A] mt-1">
            {resolutionStats.rate}%
          </div>
          <div className="text-[11px] font-mono text-[#5A6560] mt-0.5">
            {resolutionStats.resolvedOrClosed}/{resolutionStats.total} closed ·{' '}
            {resolutionStats.inProgress} active
          </div>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-white border border-[#DDE2DC] rounded-[4px] p-4">
          <h3 className="text-sm font-semibold text-[#252D2A] mb-1">
            Filtered Daily Symptom Trend
          </h3>
          <div className="text-xs text-[#5A6560] mb-3">
            Updates dynamically across date range, ward, symptom, and classification filters
          </div>
          <DailyTrendChart data={dailyTrend} />
        </div>

        <div className="lg:col-span-5 bg-white border border-[#DDE2DC] rounded-[4px] p-4">
          <h3 className="text-sm font-semibold text-[#252D2A] mb-1">
            Neighbourhood Comparison (Reports vs Baseline)
          </h3>
          <div className="text-xs text-[#5A6560] mb-3">
            Vertical tick indicates expected baseline for selected period
          </div>
          <HorizontalBarChart items={neighbourhoodBars} unit=" rpts" />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 bg-white border border-[#DDE2DC] rounded-[4px] p-4">
          <h3 className="text-sm font-semibold text-[#252D2A] mb-1">
            Environmental Hazard Density by Ward
          </h3>
          <div className="text-xs text-[#5A6560] mb-3">
            Active environmental logs alongside 7d community symptom volume
          </div>
          <HorizontalBarChart items={envCoOccurrence.wardEnvCounts} unit=" logs" />
        </div>

        <div className="lg:col-span-7 bg-white border border-[#DDE2DC] rounded-[4px] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#DDE2DC]">
            <h3 className="text-sm font-semibold text-[#252D2A]">
              Alert History & Investigation Outcomes
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#FAFBF9] border-b border-[#DDE2DC] text-[#5A6560]">
                  <th className="py-2 px-4 font-medium">Alert ID</th>
                  <th className="py-2 px-3 font-medium">Ward</th>
                  <th className="py-2 px-3 font-medium">Risk</th>
                  <th className="py-2 px-3 font-medium">Status</th>
                  <th className="py-2 px-4 font-medium">Outcome / Officer</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEFE9]">
                {filteredAlerts.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-[#5A6560]">
                      No alert history matches selected filters.
                    </td>
                  </tr>
                ) : (
                  filteredAlerts.map((alt) => (
                    <tr key={alt.id}>
                      <td className="py-2.5 px-4 font-mono font-medium text-[#252D2A]">
                        {alt.alertCode}
                      </td>
                      <td className="py-2.5 px-3 text-[#252D2A]">{alt.neighbourhoodName}</td>
                      <td className="py-2.5 px-3">
                        <RiskBadge classification={alt.classification} />
                      </td>
                      <td className="py-2.5 px-3">
                        <AlertStatusBadge status={alt.status} />
                      </td>
                      <td className="py-2.5 px-4 text-[#5A6560]">
                        {alt.outcomeSummary || alt.assignedOfficer}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
