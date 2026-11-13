import React from 'react';
import { IndoreHealthMap } from '../components/IndoreHealthMap';
import { useHealthShield } from '../context/HealthShieldContext';

export const MapPage: React.FC = () => {
  const { assessments, weather } = useHealthShield();

  const elevatedCount = assessments.filter(
    (a) => a.classification === 'Elevated' || a.classification === 'High priority'
  ).length;

  return (
    <div className="space-y-4">
      <div className="bg-white border border-[#DDE2DC] rounded-[4px] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div>
          <span className="font-semibold text-[#252D2A]">
            Indore Live Surveillance Map (OpenStreetMap + Leaflet)
          </span>
          <span className="text-[#5A6560] ml-2">
            · {assessments.length} wards monitored · {elevatedCount} flagged for verification
          </span>
        </div>
        <div className="font-mono text-[#5A6560]">
          {weather
            ? `Indore Base (${weather.source === 'open-meteo-live' ? 'Open-Meteo Modelled/Live' : 'Simulated'}): ${weather.current.temperatureC}°C · ${weather.current.precipitationMm}mm · Ward AQI active on map`
            : 'Loading live weather & AQI telemetry...'}
        </div>
      </div>

      <IndoreHealthMap />
    </div>
  );
};
