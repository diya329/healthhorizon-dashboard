import React from 'react';
import { AlertStatus, RiskClassification } from '../types/healthshield';

export const RiskBadge: React.FC<{ classification: RiskClassification }> = ({ classification }) => {
  const styles: Record<RiskClassification, string> = {
    Normal: 'bg-[#EEF4F2] text-[#1F635B] border-[#C5DAD5]',
    Watch: 'bg-[#EEF2F6] text-[#35536B] border-[#C8D4DF]',
    Elevated: 'bg-[#FBF4E7] text-[#8F6118] border-[#E6CF9F]',
    'High priority': 'bg-[#FBECEB] text-[#A23530] border-[#E8BFBC]',
  };

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 text-xs font-medium border rounded-[3px] whitespace-nowrap ${styles[classification]}`}
    >
      {classification}
    </span>
  );
};

export const AlertStatusBadge: React.FC<{ status: AlertStatus }> = ({ status }) => {
  const styles: Record<AlertStatus, string> = {
    New: 'bg-[#FBECEB] text-[#A23530] border-[#E8BFBC]',
    'Under Review': 'bg-[#FBF4E7] text-[#8F6118] border-[#E6CF9F]',
    'Investigation Started': 'bg-[#ECF3F8] text-[#28567A] border-[#BDD3E4]',
    Verified: 'bg-[#F5EEF8] text-[#66367A] border-[#D9C4E3]',
    Dismissed: 'bg-[#F0F1EF] text-[#525A56] border-[#D5D9D4]',
    Resolved: 'bg-[#EEF4F2] text-[#1F635B] border-[#C5DAD5]',
  };

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 text-xs font-medium border rounded-[3px] whitespace-nowrap ${styles[status]}`}
    >
      {status}
    </span>
  );
};

export const SimulatedTag: React.FC<{ simulated?: boolean }> = ({ simulated = true }) => {
  if (!simulated) {
    return (
      <span className="inline-flex items-center px-1.5 py-0.5 text-[11px] font-mono font-medium bg-[#E9F3F1] text-[#1F635B] border border-[#BED9D3] rounded-[2px] whitespace-nowrap">
        USER SUBMITTED
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-1.5 py-0.5 text-[11px] font-mono font-medium bg-[#F1F2EE] text-[#5A6560] border border-[#D8DCD5] rounded-[2px] whitespace-nowrap">
      SIMULATED DATA
    </span>
  );
};
