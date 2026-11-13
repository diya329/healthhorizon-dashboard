import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useHealthShield } from '../context/HealthShieldContext';
import { SimulatedTag } from '../components/StatusBadge';
import { PreventionAction } from '../types/healthshield';

export const PreventionPage: React.FC = () => {
  const navigate = useNavigate();
  const { preventionActions, updatePreventionActionStatus, neighbourhoods, setSelectedNeighbourhoodId } =
    useHealthShield();

  const [nbFilter, setNbFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | PreventionAction['status']>('all');

  const filteredActions = useMemo(() => {
    return preventionActions.filter((a) => {
      if (nbFilter !== 'all' && a.neighbourhoodId !== nbFilter) return false;
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      return true;
    });
  }, [nbFilter, preventionActions, statusFilter]);

  const priorityStyles: Record<PreventionAction['priority'], string> = {
    Urgent: 'bg-[#FBECEB] text-[#A23530] border-[#E8BFBC]',
    Elevated: 'bg-[#FBF4E7] text-[#8F6118] border-[#E6CF9F]',
    Routine: 'bg-[#EEF4F2] text-[#1F635B] border-[#C5DAD5]',
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-[#DDE2DC] rounded-[4px] p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-3xl">
          <h2 className="text-base font-semibold text-[#252D2A]">
            Contextual Prevention & Field Verification Engine
          </h2>
          <p className="text-xs text-[#5A6560] mt-1">
            Every suggested intervention links directly to triggering symptom, environmental, and
            facility signals. Recommendations serve strictly as{' '}
            <strong>decision-support prompts for authorised public-health officers</strong> — never
            as medical diagnoses or autonomous orders.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={nbFilter}
            onChange={(e) => setNbFilter(e.target.value)}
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
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | PreventionAction['status'])}
            className="px-2.5 py-1.5 bg-[#FAFBF9] border border-[#CED4CC] rounded-[3px]"
          >
            <option value="all">All Statuses</option>
            <option value="Suggested">Suggested</option>
            <option value="Dispatched">Dispatched</option>
            <option value="Completed">Completed</option>
          </select>
        </div>
      </div>

      {filteredActions.length === 0 ? (
        <div className="bg-white border border-[#DDE2DC] rounded-[4px] p-8 text-center text-xs text-[#5A6560]">
          No prevention actions match the selected filters.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredActions.map((act) => (
            <div
              key={act.id}
              className="bg-white border border-[#DDE2DC] rounded-[4px] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
            >
              <div className="space-y-1.5 max-w-3xl">
                <div className="flex items-center gap-2 flex-wrap text-xs">
                  <span
                    className={`px-2 py-0.5 text-[11px] font-medium border rounded-[3px] ${
                      priorityStyles[act.priority]
                    }`}
                  >
                    {act.priority} Priority
                  </span>
                  <span className="font-semibold text-[#252D2A]">{act.neighbourhoodName}</span>
                  <SimulatedTag simulated={act.isSimulated} />
                </div>
                <h3 className="text-sm font-semibold text-[#252D2A]">{act.title}</h3>
                <p className="text-xs text-[#5A6560] leading-relaxed">{act.rationale}</p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedNeighbourhoodId(act.neighbourhoodId);
                    navigate('/map');
                  }}
                  className="px-2.5 py-1.5 text-xs bg-white border border-[#CED4CC] hover:bg-[#F5F6F3] text-[#252D2A] rounded-[3px] cursor-pointer"
                >
                  View Ward on Map
                </button>
                <select
                  aria-label={`Status for ${act.title}`}
                  value={act.status}
                  onChange={(e) =>
                    updatePreventionActionStatus(
                      act.id,
                      e.target.value as PreventionAction['status']
                    )
                  }
                  className={`px-2.5 py-1.5 text-xs font-medium border rounded-[3px] cursor-pointer ${
                    act.status === 'Completed'
                      ? 'bg-[#EEF4F2] text-[#1F635B] border-[#BED9D3]'
                      : act.status === 'Dispatched'
                        ? 'bg-[#ECF3F8] text-[#28567A] border-[#BDD3E4]'
                        : 'bg-[#FAFBF9] text-[#252D2A] border-[#CED4CC]'
                  }`}
                >
                  <option value="Suggested">Suggested</option>
                  <option value="Dispatched">Dispatched</option>
                  <option value="Completed">Completed</option>
                </select>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
