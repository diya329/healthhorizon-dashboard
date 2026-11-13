import React, { useEffect, useMemo, useState } from 'react';
import { Mail, Send } from 'lucide-react';
import { useHealthShield } from '../context/HealthShieldContext';
import { HEALTH_OFFICERS, OFFICER_EMAIL_DIRECTORY } from '../data/indoreSeed';
import { AlertStatusBadge, RiskBadge, SimulatedTag } from '../components/StatusBadge';
import { AlertStatus } from '../types/healthshield';

const ALERT_STATUSES: AlertStatus[] = [
  'New',
  'Under Review',
  'Investigation Started',
  'Verified',
  'Dismissed',
  'Resolved',
];

export const AlertsPage: React.FC = () => {
  const {
    alerts,
    updateAlertWorkflow,
    userProfile,
    emailNotifications,
    dispatchAlertEmailNotification,
  } = useHealthShield();

  const [statusFilter, setStatusFilter] = useState<'all' | AlertStatus>('all');
  const [selectedAlertId, setSelectedAlertId] = useState<string>(alerts[0]?.id ?? '');

  const [officerDraft, setOfficerDraft] = useState('');
  const [statusDraft, setStatusDraft] = useState<AlertStatus>('Under Review');
  const [noteDraft, setNoteDraft] = useState('');
  const [outcomeDraft, setOutcomeDraft] = useState('');
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [emailFeedback, setEmailFeedback] = useState<string | null>(null);

  const filteredAlerts = useMemo(() => {
    if (statusFilter === 'all') return alerts;
    return alerts.filter((a) => a.status === statusFilter);
  }, [alerts, statusFilter]);

  const activeAlert = useMemo(() => {
    return (
      alerts.find((a) => a.id === selectedAlertId) ?? filteredAlerts[0] ?? alerts[0] ?? null
    );
  }, [alerts, filteredAlerts, selectedAlertId]);

  useEffect(() => {
    if (activeAlert) {
      setOfficerDraft(activeAlert.assignedOfficer);
      setStatusDraft(activeAlert.status);
      setOutcomeDraft(activeAlert.outcomeSummary);
      setNoteDraft('');
      setSaveMessage(null);
      setEmailFeedback(null);
    }
  }, [activeAlert?.id]);

  const activeAlertEmails = useMemo(() => {
    if (!activeAlert) return [];
    return emailNotifications.filter(
      (e) =>
        e.alertId === activeAlert.id ||
        e.neighbourhoodId === activeAlert.neighbourhoodId
    );
  }, [activeAlert, emailNotifications]);

  const handleSaveUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAlert) return;

    const res = await updateAlertWorkflow(activeAlert.id, {
      status: statusDraft,
      assignedOfficer: officerDraft,
      newNote: noteDraft,
      outcomeSummary: outcomeDraft,
    });
    setSaveMessage(res.message);
    if (res.ok) setNoteDraft('');
  };

  const handleManualEmailDispatch = async () => {
    if (!activeAlert) return;
    const res = await dispatchAlertEmailNotification(activeAlert.id, officerDraft);
    setEmailFeedback(res.message);
  };

  return (
    <div className="space-y-6">
      {/* Status Filter Bar */}
      <div className="bg-white border border-[#DDE2DC] rounded-[4px] p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-[3px] cursor-pointer ${
              statusFilter === 'all'
                ? 'bg-[#173C35] text-white'
                : 'bg-[#F5F6F3] text-[#4A5550] hover:bg-[#ECEFE9]'
            }`}
          >
            All Alerts ({alerts.length})
          </button>
          {ALERT_STATUSES.map((st) => {
            const count = alerts.filter((a) => a.status === st).length;
            return (
              <button
                type="button"
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-[3px] cursor-pointer whitespace-nowrap ${
                  statusFilter === st
                    ? 'bg-[#173C35] text-white'
                    : 'bg-[#F5F6F3] text-[#4A5550] hover:bg-[#ECEFE9]'
                }`}
              >
                {st} ({count})
              </button>
            );
          })}
        </div>
        <div className="text-xs text-[#5A6560]">
          Potential anomalies require officer verification before clinical escalation.
        </div>
      </div>

      {/* Master-Detail Investigation Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Alert Queue List */}
        <div className="lg:col-span-5 bg-white border border-[#DDE2DC] rounded-[4px] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#DDE2DC] text-sm font-semibold text-[#252D2A]">
            Alert & Investigation Queue
          </div>
          {filteredAlerts.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#5A6560]">
              No alerts in status &ldquo;{statusFilter}&rdquo;.
            </div>
          ) : (
            <div className="divide-y divide-[#ECEFE9]">
              {filteredAlerts.map((alt) => {
                const isSelected = activeAlert?.id === alt.id;
                return (
                  <button
                    type="button"
                    key={alt.id}
                    onClick={() => setSelectedAlertId(alt.id)}
                    className={`w-full p-3.5 text-left transition-colors cursor-pointer space-y-1.5 ${
                      isSelected ? 'bg-[#EEF4F2]' : 'hover:bg-[#FAFBF9]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-[#252D2A]">
                        {alt.alertCode}
                      </span>
                      <AlertStatusBadge status={alt.status} />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#252D2A]">
                        {alt.neighbourhoodName}
                      </span>
                      <span className="font-mono text-xs font-semibold text-[#C94B45]">
                        Score {alt.riskScore}/100
                      </span>
                    </div>
                    <div className="text-xs text-[#5A6560] truncate">
                      Officer: {alt.assignedOfficer} ·{' '}
                      {new Date(alt.alertDate).toLocaleDateString('en-IN')}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Selected Alert Detail & Investigation Controls */}
        {activeAlert && (
          <div className="lg:col-span-7 bg-white border border-[#DDE2DC] rounded-[4px] p-5 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#ECEFE9]">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs font-semibold text-[#267A70]">
                    {activeAlert.alertCode}
                  </span>
                  <SimulatedTag simulated={activeAlert.isSimulated} />
                </div>
                <h2 className="text-lg font-semibold text-[#252D2A] mt-1">
                  {activeAlert.neighbourhoodName} — Potential Anomaly Investigation
                </h2>
                <div className="text-xs font-mono text-[#5A6560] mt-0.5">
                  Triggered: {new Date(activeAlert.alertDate).toLocaleString('en-IN')}
                </div>
              </div>
              <div className="text-right space-y-1">
                <div className="flex items-center justify-end gap-2">
                  <RiskBadge classification={activeAlert.classification} />
                  <AlertStatusBadge status={activeAlert.status} />
                </div>
                <div className="font-mono text-sm font-semibold text-[#252D2A]">
                  Risk Score: {activeAlert.riskScore}/100
                </div>
              </div>
            </div>

            {/* Triggering Signals */}
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-[#252D2A]">
                Triggering Signals & Anomaly Evidence
              </div>
              <ul className="space-y-1 text-xs">
                {activeAlert.triggeringSignals.map((sig, i) => (
                  <li
                    key={i}
                    className="px-3 py-2 bg-[#FAFBF9] border border-[#E4E8E2] rounded-[3px] text-[#252D2A]"
                  >
                    {sig}
                  </li>
                ))}
              </ul>
            </div>

            {/* Assignment, Status & Outcome Form */}
            <form onSubmit={handleSaveUpdate} className="space-y-3.5 text-xs pt-2 border-t border-[#ECEFE9]">
              <div className="text-sm font-semibold text-[#252D2A]">
                Investigation Management & Outcome Recording
              </div>

              {saveMessage && (
                <div className="p-2.5 bg-[#EEF4F2] border border-[#BED9D3] rounded-[3px] text-[#173C35] font-medium">
                  {saveMessage}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#252D2A] mb-1">
                    Assigned Health Officer
                  </label>
                  <select
                    value={officerDraft}
                    onChange={(e) => setOfficerDraft(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-[#CED4CC] rounded-[3px] text-xs"
                  >
                    <option value="Unassigned">Unassigned</option>
                    {userProfile?.displayName && (
                      <option value={userProfile.displayName}>
                        {userProfile.displayName} (Signed-in Officer)
                      </option>
                    )}
                    {HEALTH_OFFICERS.map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-[#252D2A] mb-1">
                    Investigation Status
                  </label>
                  <select
                    value={statusDraft}
                    onChange={(e) => setStatusDraft(e.target.value as AlertStatus)}
                    className="w-full px-3 py-2 bg-white border border-[#CED4CC] rounded-[3px] text-xs"
                  >
                    {ALERT_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-medium text-[#252D2A] mb-1">
                  Add Investigation Note
                </label>
                <textarea
                  rows={2}
                  maxLength={400}
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  placeholder="Field verification findings, sample collection log, or UPHC coordination note..."
                  className="w-full px-3 py-2 bg-white border border-[#CED4CC] rounded-[3px] text-xs"
                />
              </div>

              <div>
                <label className="block font-medium text-[#252D2A] mb-1">
                  Investigation Outcome Summary (Recorded upon Verification / Dismissal / Resolution)
                </label>
                <textarea
                  rows={2}
                  maxLength={600}
                  value={outcomeDraft}
                  onChange={(e) => setOutcomeDraft(e.target.value)}
                  placeholder="e.g. Water pipeline repaired and super-chlorinated; follow-up sampling negative..."
                  className="w-full px-3 py-2 bg-white border border-[#CED4CC] rounded-[3px] text-xs"
                />
              </div>

              <button
                type="submit"
                className="px-4 py-2 bg-[#173C35] hover:bg-[#1E4E45] text-white text-xs font-medium rounded-[3px] cursor-pointer"
              >
                Save Investigation Update
              </button>
            </form>

            {/* Officer Email Notification Status (Score > 75 Rule) */}
            <div className="pt-3 border-t border-[#ECEFE9] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#252D2A]">
                  <Mail className="w-3.5 h-3.5 text-[#267A70]" />
                  Officer Email Notification (Auto-triggers when Score &gt; 75)
                </div>
                {activeAlert.riskScore > 75 && (
                  <button
                    type="button"
                    onClick={handleManualEmailDispatch}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium bg-[#173C35] hover:bg-[#1E4E45] text-white rounded-[3px] cursor-pointer"
                  >
                    <Send className="w-3 h-3" />
                    Simulate Email Dispatch
                  </button>
                )}
              </div>

              {emailFeedback && (
                <div className="p-2 bg-[#EEF4F2] border border-[#BED9D3] rounded-[3px] text-xs text-[#173C35]">
                  {emailFeedback}
                </div>
              )}

              {activeAlert.riskScore > 75 ? (
                <div className="p-2.5 bg-[#FAFBF9] border border-[#DDE2DC] rounded-[3px] text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-[#252D2A]">
                      Designated recipient:{' '}
                      {officerDraft !== 'Unassigned'
                        ? officerDraft
                        : 'Dr. Farhan Siddiqui (District RRT Coordinator)'}
                    </span>
                    <span className="font-mono text-[11px] text-[#267A70]">
                      {OFFICER_EMAIL_DIRECTORY[officerDraft] ?? 'rrt.duty.desk@indorehealth.demo'}
                    </span>
                  </div>
                  <div className="text-[#5A6560]">
                    {activeAlertEmails.length > 0
                      ? `Last simulated dispatch: ${new Date(
                          activeAlertEmails[0].sentAt
                        ).toLocaleString('en-IN')} (${activeAlertEmails[0].triggerReason})`
                      : 'Eligible for priority officer email dispatch (score > 75).'}
                  </div>
                </div>
              ) : (
                <div className="p-2.5 bg-[#FAFBF9] border border-[#E4E8E2] rounded-[3px] text-xs text-[#5A6560]">
                  Current score ({activeAlert.riskScore}/100) is below the 75-point auto-email
                  escalation threshold.
                </div>
              )}
            </div>

            {/* Investigation Timeline */}
            <div className="pt-3 border-t border-[#ECEFE9] space-y-2">
              <div className="text-xs font-semibold text-[#252D2A]">
                Investigation Log ({activeAlert.investigationNotes.length})
              </div>
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {activeAlert.investigationNotes.map((n) => (
                  <div
                    key={n.id}
                    className="p-2.5 bg-[#FAFBF9] border border-[#E4E8E2] rounded-[3px] text-xs"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#5A6560]">
                      <span className="font-medium text-[#252D2A]">{n.author}</span>
                      <span className="font-mono">
                        {new Date(n.timestamp).toLocaleString('en-IN')}
                      </span>
                    </div>
                    <p className="text-[#252D2A] mt-1">{n.note}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Simulated Email Notification Dispatch Ledger */}
      <section className="bg-white border border-[#DDE2DC] rounded-[4px] overflow-hidden">
        <div className="px-4 py-3 border-b border-[#DDE2DC] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[#252D2A]">
              Simulated Officer Email Notification Log ({emailNotifications.length})
            </h3>
            <p className="text-xs text-[#5A6560]">
              Mock email dispatches generated automatically when a neighbourhood anomaly score
              exceeds 75. No external emails are transmitted.
            </p>
          </div>
          <span className="px-2 py-0.5 text-[11px] font-mono bg-[#F5F6F3] text-[#5A6560] border border-[#D8DCD5] rounded-[2px]">
            SIMULATED EMAIL QUEUE
          </span>
        </div>

        {emailNotifications.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#5A6560]">
            No officer email notifications dispatched yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#FAFBF9] border-b border-[#DDE2DC] text-[#5A6560]">
                  <th className="py-2.5 px-4 font-medium">Sent Time</th>
                  <th className="py-2.5 px-3 font-medium">Alert / Ward</th>
                  <th className="py-2.5 px-3 font-medium text-right">Score</th>
                  <th className="py-2.5 px-3 font-medium">Designated Officer</th>
                  <th className="py-2.5 px-3 font-medium">Subject & Advisory</th>
                  <th className="py-2.5 px-4 font-medium">Dispatch Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEFE9]">
                {emailNotifications.map((eml) => (
                  <tr key={eml.id} className="hover:bg-[#FAFBF9]">
                    <td className="py-2.5 px-4 font-mono text-[11px] text-[#5A6560] whitespace-nowrap">
                      {new Date(eml.sentAt).toLocaleString('en-IN', {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <div className="font-mono font-semibold text-[#252D2A]">{eml.alertCode}</div>
                      <div className="text-[#5A6560]">{eml.neighbourhoodName}</div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold text-[#C94B45]">
                      {eml.riskScore}/100
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-[#252D2A]">{eml.recipientOfficer}</div>
                      <div className="font-mono text-[11px] text-[#5A6560]">
                        {eml.recipientEmail}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 max-w-md">
                      <div className="font-medium text-[#252D2A]">{eml.subject}</div>
                      <div className="text-[#5A6560] mt-0.5">{eml.bodyPreview}</div>
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-mono bg-[#EEF4F2] text-[#1F635B] border border-[#C5DAD5] rounded-[2px]">
                        {eml.status} · {eml.triggerReason}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
