import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bot,
  Crosshair,
  Layers,
  MapPin,
  Maximize2,
  Minus,
  Plus,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { useHealthShield } from '../context/HealthShieldContext';
import { INDORE_CENTER, INDORE_HEALTH_FACILITIES } from '../data/indoreSeed';
import { generateContextualActions } from '../engine/preventionEngine';
import {
  classifyAqi,
  fetchLocationEnvTelemetryBatch,
  GeocodedPlace,
  reverseGeocodePlaceLabel,
  searchRealWorldLocation,
} from '../services/weatherService';
import {
  AqiScale,
  LocationEnvTelemetry,
  NeighbourhoodRiskAssessment,
  RiskClassification,
} from '../types/healthshield';
import { RiskBadge, SimulatedTag } from './StatusBadge';

export interface MapLayerState {
  community: boolean;
  clusters: boolean;
  environmental: boolean;
  waterlogging: boolean;
  weather: boolean;
  aqiLabels: boolean;
  facilities: boolean;
}

const CLASSIFICATION_COLOR: Record<RiskClassification, string> = {
  Normal: '#267A70',
  Watch: '#4A6B82',
  Elevated: '#C18A32',
  'High priority': '#C94B45',
};

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function buildEnvPopupHtml(
  title: string,
  subtitle: string,
  telemetry: LocationEnvTelemetry | undefined,
  aqiScale: AqiScale,
  extraFooter?: string
): string {
  if (!telemetry) {
    return `
      <div style="padding:10px 12px;font-family:'IBM Plex Sans',sans-serif;color:#252D2A;">
        <div style="font-size:11px;color:#5A6560;font-family:'IBM Plex Mono',monospace;">${subtitle}</div>
        <div style="font-size:14px;font-weight:600;margin:2px 0 6px;">${title}</div>
        <div style="font-size:12px;color:#5A6560;">Fetching live Open-Meteo AQI & weather telemetry...</div>
      </div>
    `;
  }

  if (telemetry.source === 'unavailable') {
    return `
      <div style="padding:10px 12px;font-family:'IBM Plex Sans',sans-serif;color:#252D2A;max-width:270px;">
        <div style="font-size:11px;color:#5A6560;font-family:'IBM Plex Mono',monospace;">${subtitle}</div>
        <div style="font-size:14px;font-weight:600;margin:2px 0 6px;">${title}</div>
        <div style="font-size:12px;color:#A23530;">Live environmental telemetry unavailable (${
          telemetry.error ?? 'network error'
        }). No dummy AQI shown.</div>
      </div>
    `;
  }

  const aqiVal = aqiScale === 'us_aqi' ? telemetry.usAqi : telemetry.europeanAqi;
  const aqiMeta = classifyAqi(aqiVal, aqiScale);
  const tempStr = telemetry.temperatureC !== null ? `${telemetry.temperatureC.toFixed(1)}°C` : 'N/A';
  const rainStr = telemetry.precipitationMm !== null ? `${telemetry.precipitationMm.toFixed(1)} mm` : 'N/A';
  const pm25Str = telemetry.pm25 !== null ? `${telemetry.pm25.toFixed(1)} µg/m³` : 'N/A';
  const pm10Str = telemetry.pm10 !== null ? `${telemetry.pm10.toFixed(1)} µg/m³` : 'N/A';
  const no2Str = telemetry.no2 !== null ? `${telemetry.no2.toFixed(1)} µg/m³` : 'N/A';
  const o3Str = telemetry.o3 !== null ? `${telemetry.o3.toFixed(1)} µg/m³` : 'N/A';
  const updatedStr = new Date(telemetry.fetchedAt).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  return `
    <div style="padding:10px 12px;font-family:'IBM Plex Sans',sans-serif;color:#252D2A;min-width:250px;max-width:295px;">
      <div style="font-size:10px;color:#5A6560;font-family:'IBM Plex Mono',monospace;">${subtitle}</div>
      <div style="font-size:14px;font-weight:600;margin:2px 0 6px;">${title}</div>

      <div style="display:flex;align-items:center;justify-content:space-between;padding:6px 8px;background:${aqiMeta.bgTint};border:1px solid ${aqiMeta.borderTint};border-radius:3px;margin-bottom:8px;">
        <div>
          <div style="font-size:10px;color:${aqiMeta.textColor};font-family:'IBM Plex Mono',monospace;">${aqiMeta.scaleLabel} (Modelled)</div>
          <div style="font-size:15px;font-weight:700;color:${aqiMeta.textColor};font-family:'IBM Plex Mono',monospace;">
            AQI ${aqiVal ?? 'N/A'} · ${aqiMeta.category}
          </div>
        </div>
        <span style="width:10px;height:10px;border-radius:2px;background:${aqiMeta.color};display:inline-block;"></span>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px 10px;font-size:11px;margin-bottom:6px;">
        <div>Temp: <strong style="font-family:'IBM Plex Mono',monospace;">${tempStr}</strong></div>
        <div>Rainfall: <strong style="font-family:'IBM Plex Mono',monospace;">${rainStr}</strong></div>
        <div>PM2.5: <strong style="font-family:'IBM Plex Mono',monospace;">${pm25Str}</strong></div>
        <div>PM10: <strong style="font-family:'IBM Plex Mono',monospace;">${pm10Str}</strong></div>
        <div>NO₂: <strong style="font-family:'IBM Plex Mono',monospace;">${no2Str}</strong></div>
        <div>O₃: <strong style="font-family:'IBM Plex Mono',monospace;">${o3Str}</strong></div>
      </div>

      <div style="font-size:10px;color:#5A6560;padding-top:6px;border-top:1px solid #E4E8E2;line-height:1.35;">
        <div><strong>Source:</strong> Open-Meteo Weather & Air Quality API (CAMS/ECMWF modelled estimate, not an Indian CPCB ground station)</div>
        <div><strong>Updated:</strong> ${updatedStr} · ${telemetry.lat.toFixed(3)}°N, ${telemetry.lng.toFixed(3)}°E</div>
        ${extraFooter ? `<div style="margin-top:4px;color:#173C35;">${extraFooter}</div>` : ''}
      </div>
    </div>
  `;
}

export const IndoreHealthMap: React.FC<{
  initialSelectedId?: string | null;
}> = ({ initialSelectedId = null }) => {
  const navigate = useNavigate();
  const {
    assessments,
    environmental,
    reports,
    selectedNeighbourhoodId,
    setSelectedNeighbourhoodId,
    mlStatus,
    mlError,
    colabDemoActive,
    askAiAboutWard,
  } = useHealthShield();

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const layerGroupsRef = useRef<{
    community: L.LayerGroup;
    clusters: L.LayerGroup;
    environmental: L.LayerGroup;
    waterlogging: L.LayerGroup;
    weather: L.LayerGroup;
    facilities: L.LayerGroup;
    searchPin: L.LayerGroup;
  } | null>(null);

  const [layers, setLayers] = useState<MapLayerState>({
    community: true,
    clusters: true,
    environmental: true,
    waterlogging: true,
    weather: true,
    aqiLabels: true,
    facilities: true,
  });

  const [aqiScale, setAqiScale] = useState<AqiScale>('us_aqi');
  const [wardTelemetry, setWardTelemetry] = useState<Record<string, LocationEnvTelemetry>>({});
  const [viewportTelemetry, setViewportTelemetry] = useState<LocationEnvTelemetry | null>(null);
  const [searchedPlace, setSearchedPlace] = useState<GeocodedPlace | null>(null);
  const [telemetryLoading, setTelemetryLoading] = useState<boolean>(false);

  const [mapZoom, setMapZoom] = useState<number>(12);
  const lastViewportFetchRef = useRef<{ lat: number; lng: number }>({
    lat: INDORE_CENTER[0],
    lng: INDORE_CENTER[1],
  });
  const panTimerRef = useRef<number | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [cityResults, setCityResults] = useState<GeocodedPlace[]>([]);
  const [searchingCity, setSearchingCity] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [focusedLocationLabel, setFocusedLocationLabel] = useState('Indore, Madhya Pradesh');

  const [tileStats, setTileStats] = useState({ loaded: 0, errors: 0 });
  const [mapInitError, setMapInitError] = useState<string | null>(null);

  // Sync initial selection
  useEffect(() => {
    if (initialSelectedId) {
      setSelectedNeighbourhoodId(initialSelectedId);
    }
  }, [initialSelectedId, setSelectedNeighbourhoodId]);

  const activeAssessment: NeighbourhoodRiskAssessment | null = useMemo(() => {
    if (!selectedNeighbourhoodId) return null;
    return assessments.find((a) => a.neighbourhood.id === selectedNeighbourhoodId) ?? null;
  }, [assessments, selectedNeighbourhoodId]);

  const suggestedActions = useMemo(() => {
    if (!activeAssessment) return [];
    return generateContextualActions(activeAssessment);
  }, [activeAssessment]);

  // Fetch location-specific Open-Meteo AQI & Weather for all monitored wards
  const loadWardTelemetry = useCallback(
    async (forceRefresh = false) => {
      if (assessments.length === 0) return;
      setTelemetryLoading(true);
      const batchInput = assessments.map((a) => ({
        key: a.neighbourhood.id,
        locationName: a.neighbourhood.name,
        lat: a.neighbourhood.lat,
        lng: a.neighbourhood.lng,
      }));
      const res = await fetchLocationEnvTelemetryBatch(batchInput, forceRefresh);
      setWardTelemetry((prev) => ({ ...prev, ...res }));
      setTelemetryLoading(false);
    },
    [assessments]
  );

  useEffect(() => {
    loadWardTelemetry(false);
  }, [loadWardTelemetry]);

  // Fetch live AQI + Weather for any searched or panned viewport coordinate
  const fetchTelemetryForPoint = useCallback(
    async (lat: number, lng: number, label: string, forceRefresh = false) => {
      setTelemetryLoading(true);
      const res = await fetchLocationEnvTelemetryBatch(
        [{ key: 'viewport_point', locationName: label, lat, lng }],
        forceRefresh
      );
      if (res.viewport_point) {
        setViewportTelemetry(res.viewport_point);
      }
      setTelemetryLoading(false);
    },
    []
  );

  // Initialize Leaflet Map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    try {
      const map = L.map(mapContainerRef.current, {
        center: INDORE_CENTER,
        zoom: 12,
        zoomControl: false,
        scrollWheelZoom: true,
      });

      const tileLayer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
        crossOrigin: true,
      });

      tileLayer.on('tileload', () => {
        setTileStats((prev) => ({ ...prev, loaded: prev.loaded + 1 }));
      });
      tileLayer.on('tileerror', () => {
        setTileStats((prev) => ({ ...prev, errors: prev.errors + 1 }));
      });

      tileLayer.addTo(map);

      const groups = {
        clusters: L.layerGroup().addTo(map),
        community: L.layerGroup().addTo(map),
        environmental: L.layerGroup().addTo(map),
        waterlogging: L.layerGroup().addTo(map),
        weather: L.layerGroup().addTo(map),
        facilities: L.layerGroup().addTo(map),
        searchPin: L.layerGroup().addTo(map),
      };

      const handleMoveOrZoomEnd = () => {
        const z = map.getZoom();
        setMapZoom(z);

        const center = map.getCenter();
        const distFromLastKm = haversineKm(
          lastViewportFetchRef.current.lat,
          lastViewportFetchRef.current.lng,
          center.lat,
          center.lng
        );

        // Intelligently update environmental readings only when moving >= 12km from last fetched region
        if (distFromLastKm >= 12) {
          if (panTimerRef.current) window.clearTimeout(panTimerRef.current);
          panTimerRef.current = window.setTimeout(async () => {
            lastViewportFetchRef.current = { lat: center.lat, lng: center.lng };
            const distToIndore = haversineKm(
              INDORE_CENTER[0],
              INDORE_CENTER[1],
              center.lat,
              center.lng
            );
            if (distToIndore <= 20) {
              setFocusedLocationLabel('Indore, Madhya Pradesh');
              setViewportTelemetry(null);
              setSearchedPlace(null);
              groups.searchPin.clearLayers();
              return;
            }
            setSearchedPlace(null);
            groups.searchPin.clearLayers();
            const placeLabel =
              (await reverseGeocodePlaceLabel(center.lat, center.lng)) ??
              `${center.lat.toFixed(2)}°N, ${center.lng.toFixed(2)}°E`;
            setFocusedLocationLabel(placeLabel);
            await fetchTelemetryForPoint(center.lat, center.lng, placeLabel);
          }, 650);
        }
      };

      map.on('zoomend', handleMoveOrZoomEnd);
      map.on('moveend', handleMoveOrZoomEnd);

      mapRef.current = map;
      tileLayerRef.current = tileLayer;
      layerGroupsRef.current = groups;

      setTimeout(() => {
        map.invalidateSize();
      }, 150);
    } catch (err) {
      setMapInitError(err instanceof Error ? err.message : 'Failed to initialize Leaflet map.');
    }

    return () => {
      if (panTimerRef.current) window.clearTimeout(panTimerRef.current);
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        layerGroupsRef.current = null;
      }
    };
  }, [fetchTelemetryForPoint]);

  // Render markers and combined Temp/AQI/Rain labels across layers
  useEffect(() => {
    const map = mapRef.current;
    const groups = layerGroupsRef.current;
    if (!map || !groups) return;

    groups.community.clearLayers();
    groups.clusters.clearLayers();
    groups.environmental.clearLayers();
    groups.waterlogging.clearLayers();
    groups.weather.clearLayers();
    groups.facilities.clearLayers();

    // 1. Community health signals
    if (layers.community) {
      for (const a of assessments) {
        const color = CLASSIFICATION_COLOR[a.classification];
        const radius = Math.min(22, Math.max(9, 8 + a.metrics.reports7d * 1.4));
        const isSelected = a.neighbourhood.id === selectedNeighbourhoodId;
        const tel = wardTelemetry[a.neighbourhood.id];
        const aqiVal = tel ? (aqiScale === 'us_aqi' ? tel.usAqi : tel.europeanAqi) : null;
        const aqiMeta = classifyAqi(aqiVal, aqiScale);

        const marker = L.circleMarker([a.neighbourhood.lat, a.neighbourhood.lng], {
          radius,
          color: isSelected ? '#173C35' : '#FFFFFF',
          weight: isSelected ? 3 : 2,
          fillColor: color,
          fillOpacity: 0.88,
        });

        const envSummaryLine =
          tel && tel.source === 'open-meteo-modelled'
            ? `<div style="display:flex;justify-content:space-between;font-size:12px;margin-top:4px;padding-top:4px;border-top:1px solid #EEF0EC;">
                <span>Weather & ${aqiMeta.scaleLabel}</span>
                <strong style="font-family:'IBM Plex Mono',monospace;color:${aqiMeta.textColor};">
                  ${tel.temperatureC?.toFixed(1) ?? '—'}°C | AQI ${aqiVal ?? '—'} (${aqiMeta.category}) | ${tel.precipitationMm?.toFixed(1) ?? '—'} mm
                </strong>
              </div>
              <div style="font-size:10px;color:#5A6560;margin-top:2px;">PM2.5: ${tel.pm25?.toFixed(1) ?? '—'} µg/m³ · Modelled (Open-Meteo)</div>`
            : '';

        const mlLine = a.mlPrediction
          ? `<div style="margin-top:6px;padding:5px 7px;background:#EEF4F2;border:1px solid #BED9D3;border-radius:3px;font-size:11px;">
              <div style="font-weight:600;color:#173C35;">ML Model: ${a.mlPrediction.predicted_risk_category} (${a.mlPrediction.predicted_risk_score.toFixed(1)}/100)</div>
              <div style="color:#252D2A;margin-top:2px;">Priority: ${a.mlPrediction.investigation_priority}</div>
            </div>`
          : '';

        const popupHtml = `
          <div style="padding:10px 12px; font-family:'IBM Plex Sans',sans-serif; color:#252D2A;">
            <div style="font-size:11px; color:#5A6560; font-family:'IBM Plex Mono',monospace;">${a.neighbourhood.wardCode} · ${a.neighbourhood.zone}</div>
            <div style="font-size:14px; font-weight:600; margin:2px 0 6px;">${a.neighbourhood.name}</div>
            <div style="display:flex; justify-content:space-between; font-size:12px; margin-bottom:4px;">
              <span>${a.assessmentSource === 'ml-model' ? 'ML Risk Score' : 'Baseline Anomaly Score'}</span>
              <strong style="font-family:'IBM Plex Mono',monospace; color:${color};">${a.riskScore}/100 (${a.classification})</strong>
            </div>
            <div style="display:flex; justify-content:space-between; font-size:12px; margin-bottom:4px;">
              <span>Reports (7d)</span>
              <strong style="font-family:'IBM Plex Mono',monospace;">${a.metrics.reports7d} (${a.metrics.peopleAffected7d} affected)</strong>
            </div>
            <div style="display:flex; justify-content:space-between; font-size:12px;">
              <span>Vs baseline</span>
              <strong style="font-family:'IBM Plex Mono',monospace;">${a.metrics.baselineDeltaPct >= 0 ? '+' : ''}${a.metrics.baselineDeltaPct}%</strong>
            </div>
            ${mlLine}
            ${envSummaryLine}
            <div style="margin-top:8px; padding-top:6px; border-top:1px solid #E4E8E2; font-size:11px; color:#5A6560;">
              Click marker to inspect ML factors & actions in drawer
            </div>
          </div>
        `;

        marker.bindPopup(popupHtml);
        marker.on('click', () => {
          setSelectedNeighbourhoodId(a.neighbourhood.id);
        });
        marker.addTo(groups.community);
      }
    }

    // 2. Suspected illness clusters
    if (layers.clusters) {
      for (const a of assessments) {
        if (a.classification === 'Elevated' || a.classification === 'High priority') {
          const color = CLASSIFICATION_COLOR[a.classification];
          const ring = L.circle([a.neighbourhood.lat, a.neighbourhood.lng], {
            radius: a.classification === 'High priority' ? 950 : 700,
            color,
            weight: 1.8,
            dashArray: '5, 5',
            fillColor: color,
            fillOpacity: 0.11,
          });
          ring.bindPopup(`
            <div style="padding:10px 12px; font-family:'IBM Plex Sans',sans-serif;">
              <div style="font-size:11px; font-family:'IBM Plex Mono',monospace; color:${color}; font-weight:600;">POTENTIAL CLUSTER · VERIFICATION REQUIRED</div>
              <div style="font-size:13px; font-weight:600; margin-top:2px;">${a.neighbourhood.name}</div>
              <div style="font-size:12px; color:#5A6560; margin-top:4px;">${a.explanation}</div>
            </div>
          `);
          ring.on('click', () => setSelectedNeighbourhoodId(a.neighbourhood.id));
          ring.addTo(groups.clusters);
        }
      }
    }

    // 3. Environmental risk signals
    if (layers.environmental) {
      for (const env of environmental) {
        if (env.type === 'Waterlogging' || env.type === 'Standing Water') continue;
        const sevColor =
          env.severity === 'High' ? '#9C4221' : env.severity === 'Moderate' ? '#C18A32' : '#5E7C74';
        const icon = L.divIcon({
          className: '',
          html: `<div style="width:14px;height:14px;background:${sevColor};border:2px solid #fff;transform:rotate(45deg);box-shadow:0 1px 4px rgba(0,0,0,0.3);"></div>`,
          iconSize: [14, 14],
          iconAnchor: [7, 7],
        });
        const m = L.marker([env.lat, env.lng], { icon });
        m.bindPopup(`
          <div style="padding:10px 12px; font-family:'IBM Plex Sans',sans-serif;">
            <div style="font-size:11px; font-family:'IBM Plex Mono',monospace; color:#5A6560;">ENVIRONMENTAL SIGNAL · ${env.severity.toUpperCase()}</div>
            <div style="font-size:13px; font-weight:600; margin:2px 0;">${env.type}</div>
            <div style="font-size:12px; color:#252D2A;">${env.neighbourhoodName}</div>
            <div style="font-size:11px; color:#5A6560; margin-top:4px;">${env.notes}</div>
          </div>
        `);
        m.addTo(groups.environmental);
      }
    }

    // 4. Waterlogging reports
    if (layers.waterlogging) {
      const waterLogs = environmental.filter(
        (e) => e.type === 'Waterlogging' || e.type === 'Standing Water'
      );
      for (const wl of waterLogs) {
        const icon = L.divIcon({
          className: '',
          html: `<div style="width:14px;height:14px;border-radius:2px;background:#2C6B8E;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,0.3);"></div>`,
          iconSize: [14, 14],
          iconAnchor: [7, 7],
        });
        const m = L.marker([wl.lat, wl.lng], { icon });
        m.bindPopup(`
          <div style="padding:10px 12px; font-family:'IBM Plex Sans',sans-serif;">
            <div style="font-size:11px; font-family:'IBM Plex Mono',monospace; color:#2C6B8E;">WATERLOGGING OBSERVATION</div>
            <div style="font-size:13px; font-weight:600; margin:2px 0;">${wl.neighbourhoodName} (${wl.severity})</div>
            <div style="font-size:11px; color:#5A6560;">${wl.notes}</div>
          </div>
        `);
        m.addTo(groups.waterlogging);
      }

      for (const rep of reports.slice(0, 40)) {
        if (
          rep.environmentalObservation === 'Waterlogging' ||
          rep.environmentalObservation === 'Standing Water'
        ) {
          const dot = L.circleMarker([rep.lat, rep.lng], {
            radius: 5,
            color: '#FFFFFF',
            weight: 1.5,
            fillColor: '#2C6B8E',
            fillOpacity: 0.9,
          });
          dot.bindPopup(`
            <div style="padding:8px 10px; font-family:'IBM Plex Sans',sans-serif;">
              <div style="font-size:11px; font-family:'IBM Plex Mono',monospace; color:#2C6B8E;">COMMUNITY WATERLOGGING REPORT</div>
              <div style="font-size:12px; font-weight:600;">${rep.neighbourhoodName} — ${rep.approxLocation}</div>
              <div style="font-size:11px; color:#5A6560; margin-top:2px;">Symptom: ${rep.symptomCategory} (${rep.peopleAffected} affected)</div>
            </div>
          `);
          dot.addTo(groups.waterlogging);
        }
      }
    }

    // 5. Combined Temperature, AQI & Rainfall Indicators with Zoom-Aware Collision Avoidance
    if (layers.weather || layers.aqiLabels) {
      const placedBoxes: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];

      const renderEnvLabelMarker = (
        lat: number,
        lng: number,
        title: string,
        subtitle: string,
        tel: LocationEnvTelemetry | undefined,
        wardId: string | null,
        priorityBypassCollision = false
      ) => {
        const pt = map.latLngToContainerPoint([lat, lng]);
        const boxW = layers.weather && layers.aqiLabels ? 168 : layers.aqiLabels ? 152 : 96;
        const boxH = layers.aqiLabels ? 34 : 22;
        const candidate = {
          x1: pt.x - boxW / 2 - 4,
          y1: pt.y - boxH - 12,
          x2: pt.x + boxW / 2 + 4,
          y2: pt.y - 4,
        };

        // At zoom < 13, avoid overlapping adjacent labels by skipping colliding boxes
        if (!priorityBypassCollision && mapZoom < 14) {
          const collides = placedBoxes.some(
            (b) =>
              !(
                candidate.x2 < b.x1 ||
                candidate.x1 > b.x2 ||
                candidate.y2 < b.y1 ||
                candidate.y1 > b.y2
              )
          );
          if (collides) return;
        }
        placedBoxes.push(candidate);

        const aqiVal = tel ? (aqiScale === 'us_aqi' ? tel.usAqi : tel.europeanAqi) : null;
        const aqiMeta = classifyAqi(aqiVal, aqiScale);
        const tempStr =
          tel && tel.temperatureC !== null ? `${tel.temperatureC.toFixed(1)}°C` : '—°C';
        const rainStr =
          tel && tel.precipitationMm !== null ? `${tel.precipitationMm.toFixed(1)} mm` : '— mm';
        const pm25Str = tel && tel.pm25 !== null ? `${tel.pm25.toFixed(1)}` : '—';
        const aqiStr = aqiVal !== null ? `${aqiVal}` : '—';

        let html = '';
        if (layers.weather && layers.aqiLabels) {
          html = `
            <div style="background:#FFFFFF;border:1px solid ${
              aqiMeta.borderTint
            };border-left:4px solid ${
              aqiMeta.color
            };color:#252D2A;font-family:'IBM Plex Mono',monospace;padding:3px 6px;border-radius:3px;white-space:nowrap;box-shadow:0 1px 4px rgba(23,60,53,0.16);cursor:pointer;line-height:1.25;">
              <div style="font-size:10px;font-weight:600;display:flex;align-items:center;gap:4px;">
                <span>${tempStr}</span>
                <span style="color:#9AA39F;">|</span>
                <span style="color:${aqiMeta.textColor};">AQI ${aqiStr}</span>
                <span style="color:#9AA39F;">|</span>
                <span>${rainStr}</span>
              </div>
              <div style="font-size:9px;color:#4B5550;display:flex;align-items:center;gap:4px;">
                <span style="color:${aqiMeta.textColor};font-weight:600;">${aqiMeta.category}</span>
                <span>·</span>
                <span>PM2.5 ${pm25Str} µg/m³</span>
              </div>
            </div>
          `;
        } else if (layers.weather) {
          html = `
            <div style="background:#FFFFFF;border:1px solid #7FA4A8;color:#252D2A;font-family:'IBM Plex Mono',monospace;font-size:10px;font-weight:600;padding:2px 6px;border-radius:3px;white-space:nowrap;box-shadow:0 1px 3px rgba(0,0,0,0.16);cursor:pointer;">
              ${tempStr} | ${rainStr}
            </div>
          `;
        } else {
          html = `
            <div style="background:#FFFFFF;border:1px solid ${
              aqiMeta.borderTint
            };border-left:4px solid ${
              aqiMeta.color
            };color:#252D2A;font-family:'IBM Plex Mono',monospace;padding:3px 6px;border-radius:3px;white-space:nowrap;box-shadow:0 1px 4px rgba(23,60,53,0.16);cursor:pointer;line-height:1.25;">
              <div style="font-size:10px;font-weight:600;color:${aqiMeta.textColor};">
                AQI ${aqiStr} · ${aqiMeta.category}
              </div>
              <div style="font-size:9px;color:#4B5550;">PM2.5 ${pm25Str} µg/m³</div>
            </div>
          `;
        }

        const icon = L.divIcon({
          className: '',
          html,
          iconSize: [boxW, boxH],
          iconAnchor: [boxW / 2, boxH + 10],
        });

        const m = L.marker([lat, lng], {
          icon,
          interactive: true,
          zIndexOffset: wardId === selectedNeighbourhoodId ? 600 : 200,
        });

        m.bindPopup(
          buildEnvPopupHtml(
            title,
            subtitle,
            tel,
            aqiScale,
            wardId ? 'Ward details open in side panel.' : undefined
          )
        );
        m.on('click', () => {
          if (wardId) setSelectedNeighbourhoodId(wardId);
        });
        m.addTo(groups.weather);
      };

      // Render active searched/panned external location label first if outside Indore
      if (viewportTelemetry) {
        renderEnvLabelMarker(
          viewportTelemetry.lat,
          viewportTelemetry.lng,
          viewportTelemetry.locationName,
          'LIVE LOCATION TELEMETRY',
          viewportTelemetry,
          null,
          true
        );
      }

      // Prioritize selected ward & highest-risk wards when resolving label collisions
      const prioritizedWards = [...assessments].sort((a, b) => {
        if (a.neighbourhood.id === selectedNeighbourhoodId) return -1;
        if (b.neighbourhood.id === selectedNeighbourhoodId) return 1;
        return b.riskScore - a.riskScore;
      });

      for (const a of prioritizedWards) {
        const tel = wardTelemetry[a.neighbourhood.id];
        renderEnvLabelMarker(
          a.neighbourhood.lat,
          a.neighbourhood.lng,
          a.neighbourhood.name,
          `${a.neighbourhood.wardCode} · ${a.neighbourhood.zone}`,
          tel,
          a.neighbourhood.id,
          a.neighbourhood.id === selectedNeighbourhoodId
        );
      }
    }

    // 6. Public health facilities
    if (layers.facilities) {
      for (const fac of INDORE_HEALTH_FACILITIES) {
        const icon = L.divIcon({
          className: '',
          html: `<div style="width:20px;height:20px;background:#173C35;color:#FFFFFF;border:2px solid #FFFFFF;border-radius:3px;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:13px;box-shadow:0 1px 4px rgba(0,0,0,0.3);">+</div>`,
          iconSize: [20, 20],
          iconAnchor: [10, 10],
        });
        const m = L.marker([fac.lat, fac.lng], { icon });
        m.bindPopup(`
          <div style="padding:10px 12px; font-family:'IBM Plex Sans',sans-serif;">
            <div style="font-size:11px; font-family:'IBM Plex Mono',monospace; color:#173C35;">PUBLIC HEALTH FACILITY</div>
            <div style="font-size:13px; font-weight:600; margin:2px 0;">${fac.name}</div>
            <div style="font-size:12px; color:#252D2A;">${fac.type} · ${fac.wardArea}</div>
            <div style="font-size:11px; color:#5A6560; margin-top:4px;">OPD Status: <strong>${fac.opdStatus}</strong></div>
            <div style="font-size:11px; color:#5A6560; margin-top:2px;">${fac.notes}</div>
          </div>
        `);
        m.addTo(groups.facilities);
      }
    }
  }, [
    aqiScale,
    assessments,
    environmental,
    layers,
    mapZoom,
    reports,
    selectedNeighbourhoodId,
    setSelectedNeighbourhoodId,
    viewportTelemetry,
    wardTelemetry,
  ]);

  // Keep searched pin popup synced when viewportTelemetry arrives for that searched city
  useEffect(() => {
    const groups = layerGroupsRef.current;
    if (!groups || !searchedPlace || !viewportTelemetry) return;
    if (
      haversineKm(searchedPlace.lat, searchedPlace.lng, viewportTelemetry.lat, viewportTelemetry.lng) >
      5
    ) {
      return;
    }

    groups.searchPin.clearLayers();
    const pin = L.circleMarker([searchedPlace.lat, searchedPlace.lng], {
      radius: 7,
      color: '#173C35',
      weight: 2.5,
      fillColor: '#267A70',
      fillOpacity: 0.92,
    });
    pin.bindPopup(
      buildEnvPopupHtml(
        searchedPlace.displayName.split(',').slice(0, 2).join(','),
        'SEARCHED CITY / LOCATION',
        viewportTelemetry,
        aqiScale
      )
    );
    pin.addTo(groups.searchPin);
  }, [aqiScale, searchedPlace, viewportTelemetry]);

  const matchingWards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return assessments.filter(
      (a) =>
        a.neighbourhood.name.toLowerCase().includes(q) ||
        a.neighbourhood.wardCode.toLowerCase().includes(q) ||
        a.neighbourhood.zone.toLowerCase().includes(q)
    );
  }, [assessments, searchQuery]);

  const handleCitySearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearchError(null);
    setCityResults([]);

    if (matchingWards.length === 1) {
      const target = matchingWards[0];
      lastViewportFetchRef.current = { lat: target.neighbourhood.lat, lng: target.neighbourhood.lng };
      setSearchedPlace(null);
      setViewportTelemetry(null);
      layerGroupsRef.current?.searchPin.clearLayers();
      zoomToCoordinates(target.neighbourhood.lat, target.neighbourhood.lng, 14);
      setSelectedNeighbourhoodId(target.neighbourhood.id);
      setFocusedLocationLabel(`${target.neighbourhood.name}, Indore`);
      return;
    }

    setSearchingCity(true);
    try {
      const results = await searchRealWorldLocation(searchQuery);
      if (results.length === 0) {
        setSearchError(`No geographical coordinates found for "${searchQuery}".`);
      } else {
        setCityResults(results);
      }
    } catch (err) {
      setSearchError(
        err instanceof Error ? err.message : 'Unable to reach OpenStreetMap geocoding service.'
      );
    } finally {
      setSearchingCity(false);
    }
  };

  const zoomToCoordinates = (lat: number, lng: number, zoom = 14) => {
    mapRef.current?.flyTo([lat, lng], zoom, { duration: 0.7 });
  };

  const navigateToCityResult = async (place: GeocodedPlace) => {
    const map = mapRef.current;
    const groups = layerGroupsRef.current;
    if (!map || !groups) return;

    const shortLabel = place.displayName.split(',').slice(0, 2).join(',');
    lastViewportFetchRef.current = { lat: place.lat, lng: place.lng };
    setSearchedPlace(place);
    setFocusedLocationLabel(shortLabel);
    setCityResults([]);
    setSelectedNeighbourhoodId(null);

    groups.searchPin.clearLayers();
    const pin = L.circleMarker([place.lat, place.lng], {
      radius: 7,
      color: '#173C35',
      weight: 2.5,
      fillColor: '#267A70',
      fillOpacity: 0.92,
    });
    pin.bindPopup(
      buildEnvPopupHtml(shortLabel, 'SEARCHED CITY / LOCATION', undefined, aqiScale)
    );
    pin.addTo(groups.searchPin);

    map.flyTo([place.lat, place.lng], 12, { duration: 0.8 });
    await fetchTelemetryForPoint(place.lat, place.lng, shortLabel, false);
  };

  const fitAllIndoreWards = () => {
    const map = mapRef.current;
    if (!map || assessments.length === 0) return;
    const bounds = L.latLngBounds(
      assessments.map((a) => [a.neighbourhood.lat, a.neighbourhood.lng] as [number, number])
    );
    lastViewportFetchRef.current = { lat: INDORE_CENTER[0], lng: INDORE_CENTER[1] };
    map.fitBounds(bounds, { padding: [44, 44], maxZoom: 13 });
    setFocusedLocationLabel('Indore, Madhya Pradesh');
    setSearchedPlace(null);
    setViewportTelemetry(null);
    layerGroupsRef.current?.searchPin.clearLayers();
  };

  const handleRefreshAllTelemetry = async () => {
    await loadWardTelemetry(true);
    if (viewportTelemetry) {
      await fetchTelemetryForPoint(
        viewportTelemetry.lat,
        viewportTelemetry.lng,
        viewportTelemetry.locationName,
        true
      );
    }
  };

  const retryMapTiles = () => {
    setTileStats({ loaded: 0, errors: 0 });
    tileLayerRef.current?.redraw();
  };

  const tilesFailing = tileStats.errors >= 4 && tileStats.loaded === 0;

  // Determine active telemetry for banner / side drawer
  const activeWardTelemetry = activeAssessment
    ? wardTelemetry[activeAssessment.neighbourhood.id]
    : undefined;
  const activeAqiVal = activeWardTelemetry
    ? aqiScale === 'us_aqi'
      ? activeWardTelemetry.usAqi
      : activeWardTelemetry.europeanAqi
    : null;
  const activeAqiMeta = classifyAqi(activeAqiVal, aqiScale);

  const viewportAqiVal = viewportTelemetry
    ? aqiScale === 'us_aqi'
      ? viewportTelemetry.usAqi
      : viewportTelemetry.europeanAqi
    : null;
  const viewportAqiMeta = classifyAqi(viewportAqiVal, aqiScale);

  return (
    <div className="bg-white border border-[#DDE2DC] rounded-[4px] overflow-hidden flex flex-col">
      {/* Map Toolbar: City/Neighbourhood Search, AQI Scale & Quick Actions */}
      <div className="p-3 border-b border-[#DDE2DC] bg-[#FAFBF9] flex flex-wrap items-center justify-between gap-3">
        <form onSubmit={handleCitySearch} className="relative flex-1 min-w-[260px] max-w-lg">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#5A6560] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchError(null);
                }}
                placeholder="Search Indore ward or any city (e.g. Khajrana, Bhopal, Delhi, Mumbai)..."
                className="w-full pl-9 pr-3 py-1.5 text-sm bg-white border border-[#CED4CC] rounded-[3px] focus:outline-none focus:border-[#267A70]"
              />
            </div>
            <button
              type="submit"
              disabled={searchingCity}
              className="px-3 py-1.5 text-xs font-medium bg-[#173C35] hover:bg-[#1E4E45] text-white rounded-[3px] whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              {searchingCity ? 'Locating...' : 'Locate'}
            </button>
          </div>

          {(matchingWards.length > 0 || cityResults.length > 0 || searchError) && (
            <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-[#CED4CC] rounded-[3px] shadow-md z-[500] max-h-64 overflow-y-auto">
              {matchingWards.map((a) => (
                <button
                  type="button"
                  key={a.neighbourhood.id}
                  onClick={() => {
                    lastViewportFetchRef.current = {
                      lat: a.neighbourhood.lat,
                      lng: a.neighbourhood.lng,
                    };
                    setSearchedPlace(null);
                    setViewportTelemetry(null);
                    layerGroupsRef.current?.searchPin.clearLayers();
                    zoomToCoordinates(a.neighbourhood.lat, a.neighbourhood.lng, 14);
                    setSelectedNeighbourhoodId(a.neighbourhood.id);
                    setFocusedLocationLabel(`${a.neighbourhood.name}, Indore`);
                    setSearchQuery('');
                    setCityResults([]);
                  }}
                  className="w-full px-3 py-2 text-left text-xs hover:bg-[#F5F6F3] flex items-center justify-between border-b border-[#EEF0EC] cursor-pointer"
                >
                  <span>
                    <strong className="text-[#252D2A]">{a.neighbourhood.name}</strong>{' '}
                    <span className="text-[#5A6560]">· {a.neighbourhood.wardCode}</span>
                  </span>
                  <RiskBadge classification={a.classification} />
                </button>
              ))}
              {cityResults.map((place, idx) => (
                <button
                  type="button"
                  key={`${place.lat}-${idx}`}
                  onClick={() => navigateToCityResult(place)}
                  className="w-full px-3 py-2 text-left text-xs hover:bg-[#F5F6F3] border-b border-[#EEF0EC] cursor-pointer"
                >
                  <div className="font-medium text-[#252D2A] truncate">{place.displayName}</div>
                  <div className="font-mono text-[11px] text-[#5A6560]">
                    {place.lat.toFixed(4)}°N, {place.lng.toFixed(4)}°E
                  </div>
                </button>
              ))}
              {searchError && (
                <div className="px-3 py-2 text-xs text-[#A23530]">{searchError}</div>
              )}
            </div>
          )}
        </form>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="inline-flex items-center border border-[#CED4CC] rounded-[3px] bg-white overflow-hidden">
            <span className="px-2 py-1 text-[11px] text-[#5A6560] bg-[#FAFBF9] border-r border-[#DDE2DC]">
              AQI Scale
            </span>
            <select
              aria-label="Select AQI scale"
              value={aqiScale}
              onChange={(e) => setAqiScale(e.target.value as AqiScale)}
              className="px-2 py-1 text-xs font-medium text-[#252D2A] bg-white focus:outline-none cursor-pointer"
            >
              <option value="us_aqi">US AQI (Modelled)</option>
              <option value="european_aqi">European AQI (Modelled)</option>
            </select>
          </div>

          <button
            type="button"
            onClick={handleRefreshAllTelemetry}
            disabled={telemetryLoading}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-white border border-[#CED4CC] hover:bg-[#F5F6F3] text-[#252D2A] font-medium rounded-[3px] cursor-pointer whitespace-nowrap disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${telemetryLoading ? 'animate-spin' : ''}`} />
            Refresh AQI
          </button>

          <button
            type="button"
            onClick={fitAllIndoreWards}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-white border border-[#CED4CC] hover:bg-[#F5F6F3] text-[#252D2A] font-medium rounded-[3px] cursor-pointer whitespace-nowrap"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            Fit Indore Bounds
          </button>
        </div>
      </div>

      {/* Independent Map Layer Switches */}
      <div className="px-3 py-2 border-b border-[#DDE2DC] bg-white flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-[#5A6560] font-medium mr-1">
            <Layers className="w-3.5 h-3.5" />
            Layers:
          </span>
          {(
            [
              { key: 'community', label: 'Community health signals' },
              { key: 'clusters', label: 'Suspected illness clusters' },
              { key: 'environmental', label: 'Environmental risk signals' },
              { key: 'waterlogging', label: 'Waterlogging reports' },
              { key: 'weather', label: 'Temperature & rainfall' },
              { key: 'aqiLabels', label: 'AQI labels' },
              { key: 'facilities', label: 'Public health facilities' },
            ] as const
          ).map((item) => {
            const active = layers[item.key];
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setLayers((prev) => ({ ...prev, [item.key]: !prev[item.key] }))}
                className={`px-2.5 py-1 rounded-[3px] border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#173C35] text-white border-[#173C35]'
                    : 'bg-[#F5F6F3] text-[#4A5550] border-[#D8DCD5] hover:bg-[#ECEFE9]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="text-[11px] font-mono text-[#5A6560]">
          Focus: {focusedLocationLabel} · Zoom {mapZoom}
        </div>
      </div>

      {/* Live External City / Viewport Environmental Bar when viewing outside Indore */}
      {viewportTelemetry && viewportTelemetry.source === 'open-meteo-modelled' && (
        <div className="px-4 py-2 bg-[#FAFBF9] border-b border-[#DDE2DC] flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-[#252D2A]">{viewportTelemetry.locationName}</span>
            <span className="font-mono text-[#252D2A]">
              {viewportTelemetry.temperatureC?.toFixed(1) ?? '—'}°C | AQI{' '}
              <span style={{ color: viewportAqiMeta.textColor }} className="font-semibold">
                {viewportAqiVal ?? '—'} ({viewportAqiMeta.category})
              </span>{' '}
              | PM2.5 {viewportTelemetry.pm25?.toFixed(1) ?? '—'} µg/m³ |{' '}
              {viewportTelemetry.precipitationMm?.toFixed(1) ?? '—'} mm
            </span>
          </div>
          <div className="text-[11px] text-[#5A6560]">
            {viewportAqiMeta.scaleLabel} · Modelled (Open-Meteo CAMS/ECMWF, not Indian CPCB station)
            · Updated{' '}
            {new Date(viewportTelemetry.fetchedAt).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </div>
        </div>
      )}

      {/* ML Backend Unavailable Banner (No fabricated ML values) */}
      {mlStatus === 'unavailable' && mlError && (
        <div className="px-4 py-2 bg-[#FBECEB] border-b border-[#E8BFBC] flex flex-wrap items-center justify-between gap-2 text-xs text-[#A23530]">
          <span>
            <strong>ML Prediction API Unavailable:</strong> {mlError} Map displays rule-based
            baseline scores only until FastAPI connection is restored.
          </span>
          <button
            type="button"
            onClick={() => navigate('/settings')}
            className="px-2.5 py-1 bg-white border border-[#E8BFBC] rounded-[3px] font-medium cursor-pointer"
          >
            Configure ML Backend
          </button>
        </div>
      )}

      {/* Tile Error Recovery Banner */}
      {(tilesFailing || mapInitError) && (
        <div className="px-4 py-2.5 bg-[#FBECEB] border-b border-[#E8BFBC] flex items-center justify-between gap-3 text-xs text-[#A23530]">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              {mapInitError ||
                'OpenStreetMap map tiles failed to load. Check network access to tile.openstreetmap.org and retry.'}
            </span>
          </div>
          <button
            type="button"
            onClick={retryMapTiles}
            className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-[#E8BFBC] text-[#A23530] font-medium rounded-[3px] cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry Map Tiles
          </button>
        </div>
      )}

      {/* Main Split: Leaflet Viewport + Neighbourhood Detail Panel */}
      <div className="relative flex flex-col lg:flex-row min-h-[560px]">
        <div className="relative flex-1 min-h-[460px] lg:min-h-[600px]">
          <div ref={mapContainerRef} className="w-full h-full min-h-[460px] lg:min-h-[600px]" />

          {/* Custom Zoom Controls */}
          <div className="absolute top-3 right-3 z-[400] flex flex-col bg-white border border-[#CED4CC] rounded-[3px] overflow-hidden shadow-sm">
            <button
              type="button"
              onClick={() => mapRef.current?.zoomIn()}
              className="p-2 hover:bg-[#F5F6F3] border-b border-[#DDE2DC] text-[#252D2A] cursor-pointer"
              aria-label="Zoom in"
              title="Zoom in"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => mapRef.current?.zoomOut()}
              className="p-2 hover:bg-[#F5F6F3] border-b border-[#DDE2DC] text-[#252D2A] cursor-pointer"
              aria-label="Zoom out"
              title="Zoom out"
            >
              <Minus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={fitAllIndoreWards}
              className="p-2 hover:bg-[#F5F6F3] text-[#252D2A] cursor-pointer"
              aria-label="Fit Indore bounds"
              title="Fit Indore bounds"
            >
              <Crosshair className="w-4 h-4" />
            </button>
          </div>

          {/* Map Legend (Health Risk + Environmental AQI Scale) */}
          <div className="absolute bottom-6 left-3 z-[400] bg-white/95 border border-[#CED4CC] rounded-[3px] p-2.5 text-[11px] space-y-2 max-w-[265px]">
            <div>
              <div className="font-semibold text-[#252D2A] mb-1">Health Anomaly Legend</div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#267A70] inline-block" />
                  Normal
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#4A6B82] inline-block" />
                  Watch
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#C18A32] inline-block" />
                  Elevated
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#C94B45] inline-block" />
                  High priority
                </span>
              </div>
            </div>

            <div className="pt-1.5 border-t border-[#ECEFE9]">
              <div className="font-semibold text-[#252D2A] mb-1">
                {aqiScale === 'us_aqi' ? 'US AQI' : 'European AQI'} Scale (Modelled)
              </div>
              <div className="grid grid-cols-3 gap-x-2 gap-y-1">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-[1px] bg-[#1E7E48] inline-block" />
                  Good
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-[1px] bg-[#D4A017] inline-block" />
                  Moderate
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-[1px] bg-[#D96B1B] inline-block" />
                  Elevated
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-[1px] bg-[#C93B3B] inline-block" />
                  Poor
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-[1px] bg-[#8B1E24] inline-block" />
                  Very poor
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-[1px] bg-[#6B2D7B] inline-block" />
                  Severe
                </span>
              </div>
            </div>

            <div className="pt-1 border-t border-[#ECEFE9] space-y-1 text-[#5A6560]">
              <div className="inline-flex items-center gap-1.5 w-full">
                <span className="w-2.5 h-2.5 bg-[#2C6B8E] rounded-[1px] inline-block shrink-0" />
                <span>Waterlogging</span>
                <span className="ml-auto inline-flex items-center gap-1">
                  <span className="w-3.5 h-3.5 bg-[#173C35] text-white text-[9px] font-bold inline-flex items-center justify-center rounded-[2px]">
                    +
                  </span>
                  Facility
                </span>
              </div>
              <div className="text-[10px] leading-tight">
                AQI & weather modelled via Open-Meteo (not Indian CPCB station). Zoom in to expand
                all overlapping ward labels.
              </div>
            </div>
          </div>
        </div>

        {/* Selected Neighbourhood Intelligence Side Panel */}
        {activeAssessment ? (
          <aside className="w-full lg:w-[390px] border-t lg:border-t-0 lg:border-l border-[#DDE2DC] bg-white flex flex-col max-h-[600px] overflow-y-auto">
            <div className="p-4 border-b border-[#DDE2DC] bg-[#FAFBF9] flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-xs font-mono text-[#5A6560]">
                  <span>{activeAssessment.neighbourhood.wardCode}</span>
                  <span>·</span>
                  <span>{activeAssessment.neighbourhood.zone}</span>
                </div>
                <h2 className="text-base font-semibold text-[#252D2A] mt-0.5">
                  {activeAssessment.neighbourhood.name}
                </h2>
                <div className="text-[11px] font-mono text-[#5A6560] mt-0.5">
                  {activeAssessment.neighbourhood.lat.toFixed(4)}°N,{' '}
                  {activeAssessment.neighbourhood.lng.toFixed(4)}°E
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedNeighbourhoodId(null)}
                className="p-1 text-[#5A6560] hover:text-[#252D2A] cursor-pointer"
                aria-label="Close detail panel"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-4 text-xs">
              {/* Anomaly Score & Classification */}
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#ECEFE9]">
                <div>
                  <div className="text-[#5A6560]">
                    {activeAssessment.assessmentSource === 'ml-model'
                      ? 'ML Predicted Risk Score'
                      : 'Baseline Anomaly Score'}
                  </div>
                  <div className="text-2xl font-mono font-semibold text-[#252D2A]">
                    {activeAssessment.riskScore}
                    <span className="text-xs font-normal text-[#5A6560]"> / 100</span>
                  </div>
                </div>
                <div className="text-right space-y-1">
                  <div>
                    <RiskBadge classification={activeAssessment.classification} />
                  </div>
                  <div className="text-[11px] text-[#5A6560] font-mono">
                    {activeAssessment.assessmentSource === 'ml-model'
                      ? 'XGBoost + Random Forest'
                      : `Confidence: ${activeAssessment.confidence} (${activeAssessment.dataCompleteness}%)`}
                  </div>
                </div>
              </div>

              {/* Trained ML Prediction Summary Card (when FastAPI backend connected) */}
              {activeAssessment.mlPrediction ? (
                <div className="p-3 bg-[#EEF4F2] border border-[#BED9D3] rounded-[3px] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#173C35]">
                      Trained ML Model Prediction
                    </span>
                    {colabDemoActive && (
                      <span className="px-1.5 py-0.5 text-[10px] font-mono bg-[#FBF4E7] text-[#8F6118] border border-[#E6CF9F] rounded-[2px]">
                        SYNTHETIC COLAB DEMO
                      </span>
                    )}
                  </div>
                  <div className="text-[#252D2A] space-y-1">
                    <div>
                      <strong>Category:</strong> {activeAssessment.mlPrediction.predicted_risk_category}{' '}
                      · <strong>Priority:</strong>{' '}
                      {activeAssessment.mlPrediction.investigation_priority}
                    </div>
                    <div>
                      <strong>Recommended Preventive Action:</strong>{' '}
                      {activeAssessment.mlPrediction.recommended_preventive_action}
                    </div>
                    {activeAssessment.mlPrediction.contributing_factors.length > 0 && (
                      <div className="pt-1 border-t border-[#C5DAD5] text-[11px] text-[#173C35]">
                        <strong>Top Model Factors:</strong>{' '}
                        {activeAssessment.mlPrediction.contributing_factors
                          .slice(0, 3)
                          .map((f) => `${f.label} (${f.importance_pct.toFixed(0)}%)`)
                          .join(' · ')}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="p-2.5 bg-[#FAFBF9] border border-[#E4E8E2] rounded-[3px] text-[11px] text-[#5A6560]">
                  {mlStatus === 'unavailable'
                    ? 'ML Prediction API unavailable — no fabricated ML predictions shown. Connect FastAPI backend in Settings to run XGBoost & Random Forest scoring.'
                    : 'ML backend not yet connected — showing rule-based baseline score.'}
                </div>
              )}

              {/* Location-Specific AQI & Weather Telemetry */}
              <div
                className="p-3 rounded-[3px] border space-y-2"
                style={{
                  backgroundColor: activeAqiMeta.bgTint,
                  borderColor: activeAqiMeta.borderTint,
                }}
              >
                <div className="flex items-center justify-between">
                  <span
                    className="font-semibold"
                    style={{ color: activeAqiMeta.textColor }}
                  >
                    Air Quality & Weather ({activeAqiMeta.scaleLabel})
                  </span>
                  <span
                    className="font-mono font-bold text-sm"
                    style={{ color: activeAqiMeta.textColor }}
                  >
                    AQI {activeAqiVal ?? '—'} · {activeAqiMeta.category}
                  </span>
                </div>
                {activeWardTelemetry && activeWardTelemetry.source === 'open-meteo-modelled' ? (
                  <>
                    <div className="grid grid-cols-3 gap-2 font-mono text-[11px] text-[#252D2A]">
                      <div>Temp: {activeWardTelemetry.temperatureC?.toFixed(1) ?? '—'}°C</div>
                      <div>Rain: {activeWardTelemetry.precipitationMm?.toFixed(1) ?? '—'} mm</div>
                      <div>PM2.5: {activeWardTelemetry.pm25?.toFixed(1) ?? '—'} µg/m³</div>
                      <div>PM10: {activeWardTelemetry.pm10?.toFixed(1) ?? '—'} µg/m³</div>
                      <div>NO₂: {activeWardTelemetry.no2?.toFixed(1) ?? '—'}</div>
                      <div>O₃: {activeWardTelemetry.o3?.toFixed(1) ?? '—'}</div>
                    </div>
                    <div className="text-[10px] text-[#4B5550] leading-tight">
                      Modelled/estimated via Open-Meteo (CAMS/ECMWF) — not an Indian CPCB ground
                      station · Updated{' '}
                      {new Date(activeWardTelemetry.fetchedAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </div>
                  </>
                ) : (
                  <div className="text-[11px] text-[#5A6560]">
                    {activeWardTelemetry?.error
                      ? `Telemetry unavailable: ${activeWardTelemetry.error}`
                      : 'Loading location-specific AQI & weather...'}
                  </div>
                )}
              </div>

              {activeAssessment.classification !== 'Normal' && (
                <div className="p-2.5 bg-[#FBF4E7] border border-[#E6CF9F] rounded-[3px] text-[#6D4910]">
                  Potential anomaly requiring verification — community & environmental signals do
                  not constitute a confirmed outbreak or clinical diagnosis.
                </div>
              )}

              {/* Zoom to Neighbourhood + Data Source */}
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() =>
                    zoomToCoordinates(
                      activeAssessment.neighbourhood.lat,
                      activeAssessment.neighbourhood.lng,
                      15
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#267A70] hover:bg-[#1F655D] text-white font-medium rounded-[3px] cursor-pointer"
                >
                  <MapPin className="w-3.5 h-3.5" />
                  Zoom to Neighbourhood
                </button>
                <SimulatedTag simulated={activeAssessment.neighbourhood.isSimulated} />
              </div>

              {/* Key Surveillance Metrics */}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <div className="p-2.5 bg-[#F5F6F3] border border-[#E4E8E2] rounded-[3px]">
                  <div className="text-[#5A6560]">Anonymous reports</div>
                  <div className="font-mono text-sm font-semibold text-[#252D2A] mt-0.5">
                    {activeAssessment.metrics.reports7d} (7d) · {activeAssessment.metrics.reports24h}{' '}
                    (24h)
                  </div>
                </div>
                <div className="p-2.5 bg-[#F5F6F3] border border-[#E4E8E2] rounded-[3px]">
                  <div className="text-[#5A6560]">Vs historical baseline</div>
                  <div className="font-mono text-sm font-semibold text-[#252D2A] mt-0.5">
                    {activeAssessment.metrics.baselineDeltaPct >= 0 ? '+' : ''}
                    {activeAssessment.metrics.baselineDeltaPct}% ({activeAssessment.metrics.currentDailyRate}
                    /d vs {activeAssessment.neighbourhood.baselineDailyReports}/d)
                  </div>
                </div>
              </div>

              {/* Main Reported Symptoms */}
              <div>
                <div className="font-semibold text-[#252D2A] mb-1.5">
                  Main reported symptom categories
                </div>
                {activeAssessment.metrics.topSymptoms.length === 0 ? (
                  <div className="text-[#5A6560]">No symptom reports recorded.</div>
                ) : (
                  <div className="space-y-1">
                    {activeAssessment.metrics.topSymptoms.map((s) => (
                      <div
                        key={s.category}
                        className="flex items-center justify-between py-1 border-b border-[#F0F2EE]"
                      >
                        <span className="text-[#252D2A]">{s.category}</span>
                        <span className="font-mono text-[#5A6560]">
                          {s.count} reports · {s.people} affected
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Environmental Risk Indicators */}
              <div>
                <div className="font-semibold text-[#252D2A] mb-1">
                  Environmental risk indicators (7d)
                </div>
                <div className="text-[#5A6560] font-mono">
                  Waterlogging: {activeAssessment.metrics.waterloggingCount7d} · Water/Drainage:{' '}
                  {activeAssessment.metrics.waterDisruptionCount7d} · Latest report:{' '}
                  {activeAssessment.metrics.latestReportAt
                    ? new Date(activeAssessment.metrics.latestReportAt).toLocaleString()
                    : 'None'}
                </div>
              </div>

              {/* Suggested Investigation Actions */}
              <div>
                <div className="font-semibold text-[#252D2A] mb-1.5">
                  Suggested verification actions
                </div>
                {suggestedActions.length === 0 ? (
                  <div className="text-[#5A6560]">
                    Continue routine municipal surveillance. No immediate escalation indicated.
                  </div>
                ) : (
                  <ul className="space-y-1.5">
                    {suggestedActions.map((act, i) => (
                      <li
                        key={i}
                        className="p-2 bg-[#FAFBF9] border border-[#DDE2DC] rounded-[3px]"
                      >
                        <div className="font-medium text-[#252D2A]">{act.title}</div>
                        <div className="text-[#5A6560] mt-0.5">{act.rationale}</div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="pt-2 border-t border-[#ECEFE9] space-y-2">
                <button
                  type="button"
                  onClick={() => askAiAboutWard(activeAssessment.neighbourhood.id)}
                  className="w-full py-2 px-3 bg-[#267A70] hover:bg-[#1F655D] text-white font-medium rounded-[3px] cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Bot className="w-3.5 h-3.5" />
                  Ask HealthShield AI to Explain Risk
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => navigate('/reports')}
                    className="flex-1 py-1.5 px-2.5 bg-white border border-[#CED4CC] hover:bg-[#F5F6F3] text-[#252D2A] font-medium rounded-[3px] cursor-pointer"
                  >
                    Log Report Here
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/alerts')}
                    className="flex-1 py-1.5 px-2.5 bg-[#173C35] hover:bg-[#1E4E45] text-white font-medium rounded-[3px] cursor-pointer"
                  >
                    Open Alerts
                  </button>
                </div>
              </div>
            </div>
          </aside>
        ) : (
          <aside className="w-full lg:w-[320px] border-t lg:border-t-0 lg:border-l border-[#DDE2DC] bg-[#FAFBF9] p-4 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="text-xs font-semibold text-[#252D2A]">
                Monitored Indore Wards ({assessments.length})
              </div>
              <p className="text-xs text-[#5A6560]">
                Select a ward marker or environmental label on the map, or pick a ward below to
                inspect health baselines and AQI/weather telemetry.
              </p>
              <div className="divide-y divide-[#E4E8E2] border border-[#DDE2DC] bg-white rounded-[3px] max-h-[460px] overflow-y-auto">
                {assessments.map((a) => {
                  const tel = wardTelemetry[a.neighbourhood.id];
                  const val = tel
                    ? aqiScale === 'us_aqi'
                      ? tel.usAqi
                      : tel.europeanAqi
                    : null;
                  const meta = classifyAqi(val, aqiScale);
                  return (
                    <button
                      type="button"
                      key={a.neighbourhood.id}
                      onClick={() => {
                        setSelectedNeighbourhoodId(a.neighbourhood.id);
                        zoomToCoordinates(a.neighbourhood.lat, a.neighbourhood.lng, 14);
                      }}
                      className="w-full px-3 py-2 text-left hover:bg-[#F5F6F3] flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[#252D2A] truncate">
                          {a.neighbourhood.name}
                        </div>
                        <div className="text-[11px] font-mono text-[#5A6560]">
                          Score {a.riskScore}/100 ·{' '}
                          {tel?.temperatureC !== null && tel?.temperatureC !== undefined
                            ? `${tel.temperatureC.toFixed(1)}°C`
                            : '—'}
                          {val !== null ? (
                            <span style={{ color: meta.textColor }}> · AQI {val}</span>
                          ) : null}
                        </div>
                      </div>
                      <RiskBadge classification={a.classification} />
                    </button>
                  );
                })}
              </div>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};
