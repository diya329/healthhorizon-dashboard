import {
  AqiCategoryLabel,
  AqiScale,
  LocationEnvTelemetry,
  WeatherSnapshot,
} from '../types/healthshield';

function weatherCodeToLabel(code: number): string {
  if (code === 0) return 'Clear sky';
  if (code <= 3) return 'Partly cloudy';
  if (code === 45 || code === 48) return 'Fog / haze';
  if (code >= 51 && code <= 57) return 'Light drizzle';
  if (code >= 61 && code <= 67) return 'Moderate to heavy rain';
  if (code >= 80 && code <= 82) return 'Rain showers';
  if (code >= 95) return 'Thunderstorm';
  return 'Cloudy / humid';
}

export function buildSimulatedWeatherFallback(errorMsg?: string): WeatherSnapshot {
  const today = new Date();
  const daily = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(today.getTime() - (6 - i) * 86400 * 1000);
    const rainPattern = [4.2, 12.8, 28.4, 34.2, 18.6, 6.4, 9.2];
    const maxPattern = [31.2, 29.8, 28.1, 27.6, 28.9, 30.1, 29.4];
    const minPattern = [22.4, 21.9, 21.3, 21.0, 21.6, 22.1, 21.8];
    return {
      date: d.toISOString().slice(0, 10),
      tempMaxC: maxPattern[i],
      tempMinC: minPattern[i],
      precipitationMm: rainPattern[i],
    };
  });

  return {
    source: 'simulated-fallback',
    fetchedAt: new Date().toISOString(),
    locationLabel: 'Indore, MP (Simulated Fallback Telemetry)',
    current: {
      temperatureC: 28.6,
      humidityPct: 78,
      precipitationMm: 9.2,
      rainMm: 9.2,
      conditionLabel: 'Simulated Rain Showers (API Offline)',
    },
    daily,
    error: errorMsg,
  };
}

export async function fetchIndoreLiveWeather(): Promise<WeatherSnapshot> {
  const url =
    'https://api.open-meteo.com/v1/forecast?latitude=22.7196&longitude=75.8577&current=temperature_2m,relative_humidity_2m,precipitation,rain,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_sum&timezone=Asia%2FKolkata&past_days=6&forecast_days=1';

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);

    if (!res.ok) {
      throw new Error(`Open-Meteo HTTP ${res.status}`);
    }

    const data = await res.json();
    const dailyTimes: string[] = data.daily?.time ?? [];
    const dailyMax: number[] = data.daily?.temperature_2m_max ?? [];
    const dailyMin: number[] = data.daily?.temperature_2m_min ?? [];
    const dailyPrecip: number[] = data.daily?.precipitation_sum ?? [];

    const daily = dailyTimes.map((date, idx) => ({
      date,
      tempMaxC: Number((dailyMax[idx] ?? 28).toFixed(1)),
      tempMinC: Number((dailyMin[idx] ?? 20).toFixed(1)),
      precipitationMm: Number((dailyPrecip[idx] ?? 0).toFixed(1)),
    }));

    return {
      source: 'open-meteo-live',
      fetchedAt: new Date().toISOString(),
      locationLabel: 'Indore, Madhya Pradesh (22.72°N, 75.86°E)',
      current: {
        temperatureC: Number((data.current?.temperature_2m ?? 28).toFixed(1)),
        humidityPct: Math.round(data.current?.relative_humidity_2m ?? 60),
        precipitationMm: Number((data.current?.precipitation ?? 0).toFixed(1)),
        rainMm: Number((data.current?.rain ?? 0).toFixed(1)),
        conditionLabel: weatherCodeToLabel(Number(data.current?.weather_code ?? 1)),
      },
      daily,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to reach Open-Meteo weather API';
    return buildSimulatedWeatherFallback(msg);
  }
}

export interface AqiClassificationMeta {
  category: AqiCategoryLabel;
  color: string;
  bgTint: string;
  borderTint: string;
  textColor: string;
  scaleLabel: string;
}

export function classifyAqi(value: number | null, scale: AqiScale): AqiClassificationMeta {
  const scaleLabel = scale === 'us_aqi' ? 'US AQI' : 'European AQI';
  if (value === null || Number.isNaN(value)) {
    return {
      category: 'Moderate',
      color: '#5A6560',
      bgTint: '#F5F6F3',
      borderTint: '#CED4CC',
      textColor: '#5A6560',
      scaleLabel,
    };
  }

  if (scale === 'us_aqi') {
    if (value <= 50) {
      return {
        category: 'Good',
        color: '#1E7E48',
        bgTint: '#EBF7F0',
        borderTint: '#8CC9A5',
        textColor: '#155C34',
        scaleLabel,
      };
    }
    if (value <= 100) {
      return {
        category: 'Moderate',
        color: '#D4A017',
        bgTint: '#FEF9E3',
        borderTint: '#E4C34C',
        textColor: '#7A5B00',
        scaleLabel,
      };
    }
    if (value <= 150) {
      return {
        category: 'Elevated',
        color: '#D96B1B',
        bgTint: '#FDF1E6',
        borderTint: '#E9AA78',
        textColor: '#94430B',
        scaleLabel,
      };
    }
    if (value <= 200) {
      return {
        category: 'Poor',
        color: '#C93B3B',
        bgTint: '#FBEBEB',
        borderTint: '#E59B9B',
        textColor: '#8E2222',
        scaleLabel,
      };
    }
    if (value <= 300) {
      return {
        category: 'Very poor',
        color: '#8B1E24',
        bgTint: '#F6E6E7',
        borderTint: '#C87E82',
        textColor: '#691318',
        scaleLabel,
      };
    }
    return {
      category: 'Severe',
      color: '#6B2D7B',
      bgTint: '#F4ECF7',
      borderTint: '#BD94C9',
      textColor: '#4E1D5B',
      scaleLabel,
    };
  }

  // European AQI (EAQI) scale: Good 0-20, Fair/Moderate 21-40, Moderate/Elevated 41-60, Poor 61-80, Very Poor 81-100, Extremely Poor/Severe >100
  if (value <= 20) {
    return {
      category: 'Good',
      color: '#1E7E48',
      bgTint: '#EBF7F0',
      borderTint: '#8CC9A5',
      textColor: '#155C34',
      scaleLabel,
    };
  }
  if (value <= 40) {
    return {
      category: 'Moderate',
      color: '#D4A017',
      bgTint: '#FEF9E3',
      borderTint: '#E4C34C',
      textColor: '#7A5B00',
      scaleLabel,
    };
  }
  if (value <= 60) {
    return {
      category: 'Elevated',
      color: '#D96B1B',
      bgTint: '#FDF1E6',
      borderTint: '#E9AA78',
      textColor: '#94430B',
      scaleLabel,
    };
  }
  if (value <= 80) {
    return {
      category: 'Poor',
      color: '#C93B3B',
      bgTint: '#FBEBEB',
      borderTint: '#E59B9B',
      textColor: '#8E2222',
      scaleLabel,
    };
  }
  if (value <= 100) {
    return {
      category: 'Very poor',
      color: '#8B1E24',
      bgTint: '#F6E6E7',
      borderTint: '#C87E82',
      textColor: '#691318',
      scaleLabel,
    };
  }
  return {
    category: 'Severe',
    color: '#6B2D7B',
    bgTint: '#F4ECF7',
    borderTint: '#BD94C9',
    textColor: '#4E1D5B',
    scaleLabel,
  };
}

interface TelemetryCacheEntry {
  expiresAt: number;
  data: LocationEnvTelemetry;
}

const telemetryCache = new Map<string, TelemetryCacheEntry>();
const TELEMETRY_TTL_MS = 5 * 60 * 1000;

function coordCacheKey(lat: number, lng: number): string {
  return `${lat.toFixed(3)},${lng.toFixed(3)}`;
}

export async function fetchLocationEnvTelemetryBatch(
  locations: Array<{ key: string; locationName: string; lat: number; lng: number }>,
  forceRefresh = false
): Promise<Record<string, LocationEnvTelemetry>> {
  const now = Date.now();
  const result: Record<string, LocationEnvTelemetry> = {};
  const toFetch: Array<{ key: string; locationName: string; lat: number; lng: number }> = [];

  for (const loc of locations) {
    const cKey = coordCacheKey(loc.lat, loc.lng);
    const cached = telemetryCache.get(cKey);
    if (!forceRefresh && cached && cached.expiresAt > now) {
      result[loc.key] = { ...cached.data, key: loc.key, locationName: loc.locationName };
    } else {
      toFetch.push(loc);
    }
  }

  if (toFetch.length === 0) {
    return result;
  }

  const lats = toFetch.map((l) => l.lat.toFixed(4)).join(',');
  const lngs = toFetch.map((l) => l.lng.toFixed(4)).join(',');

  const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lngs}&current=temperature_2m,relative_humidity_2m,precipitation,rain&timezone=auto`;
  const aqiUrl = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lats}&longitude=${lngs}&current=us_aqi,european_aqi,pm2_5,pm10,nitrogen_dioxide,ozone,sulphur_dioxide,carbon_monoxide&timezone=auto`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);

    const [weatherRes, aqiRes] = await Promise.all([
      fetch(weatherUrl, { signal: controller.signal }),
      fetch(aqiUrl, { signal: controller.signal }),
    ]);
    clearTimeout(timer);

    if (!weatherRes.ok) {
      throw new Error(`Open-Meteo Weather HTTP ${weatherRes.status}`);
    }
    if (!aqiRes.ok) {
      throw new Error(`Open-Meteo Air Quality HTTP ${aqiRes.status}`);
    }

    const weatherRaw = await weatherRes.json();
    const aqiRaw = await aqiRes.json();

    const weatherArr = Array.isArray(weatherRaw) ? weatherRaw : [weatherRaw];
    const aqiArr = Array.isArray(aqiRaw) ? aqiRaw : [aqiRaw];

    const fetchedAt = new Date().toISOString();

    toFetch.forEach((loc, idx) => {
      const w = weatherArr[idx] ?? weatherArr[0];
      const a = aqiArr[idx] ?? aqiArr[0];

      const wCur = w?.current ?? {};
      const aCur = a?.current ?? {};

      const entry: LocationEnvTelemetry = {
        key: loc.key,
        lat: loc.lat,
        lng: loc.lng,
        locationName: loc.locationName,
        source: 'open-meteo-modelled',
        isModelled: true,
        fetchedAt,
        observedTime: aCur.time ?? wCur.time ?? fetchedAt,
        temperatureC:
          typeof wCur.temperature_2m === 'number' ? Number(wCur.temperature_2m.toFixed(1)) : null,
        precipitationMm:
          typeof wCur.precipitation === 'number' ? Number(wCur.precipitation.toFixed(1)) : null,
        humidityPct:
          typeof wCur.relative_humidity_2m === 'number'
            ? Math.round(wCur.relative_humidity_2m)
            : null,
        usAqi: typeof aCur.us_aqi === 'number' ? Math.round(aCur.us_aqi) : null,
        europeanAqi:
          typeof aCur.european_aqi === 'number' ? Math.round(aCur.european_aqi) : null,
        pm25: typeof aCur.pm2_5 === 'number' ? Number(aCur.pm2_5.toFixed(1)) : null,
        pm10: typeof aCur.pm10 === 'number' ? Number(aCur.pm10.toFixed(1)) : null,
        no2:
          typeof aCur.nitrogen_dioxide === 'number'
            ? Number(aCur.nitrogen_dioxide.toFixed(1))
            : null,
        o3: typeof aCur.ozone === 'number' ? Number(aCur.ozone.toFixed(1)) : null,
        so2:
          typeof aCur.sulphur_dioxide === 'number'
            ? Number(aCur.sulphur_dioxide.toFixed(1))
            : null,
        co:
          typeof aCur.carbon_monoxide === 'number'
            ? Number(aCur.carbon_monoxide.toFixed(1))
            : null,
      };

      telemetryCache.set(coordCacheKey(loc.lat, loc.lng), {
        expiresAt: now + TELEMETRY_TTL_MS,
        data: entry,
      });
      result[loc.key] = entry;
    });

    return result;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to fetch Open-Meteo AQI & weather';
    const fetchedAt = new Date().toISOString();
    for (const loc of toFetch) {
      result[loc.key] = {
        key: loc.key,
        lat: loc.lat,
        lng: loc.lng,
        locationName: loc.locationName,
        source: 'unavailable',
        isModelled: true,
        fetchedAt,
        observedTime: fetchedAt,
        temperatureC: null,
        precipitationMm: null,
        humidityPct: null,
        usAqi: null,
        europeanAqi: null,
        pm25: null,
        pm10: null,
        no2: null,
        o3: null,
        so2: null,
        co: null,
        error: msg,
      };
    }
    return result;
  }
}

export interface GeocodedPlace {
  displayName: string;
  lat: number;
  lng: number;
  type: string;
}

export async function searchRealWorldLocation(query: string): Promise<GeocodedPlace[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&q=${encodeURIComponent(
    trimmed
  )}`;
  const res = await fetch(url, {
    headers: {
      Accept: 'application/json',
    },
  });
  if (!res.ok) {
    throw new Error(`Geocoding lookup failed (HTTP ${res.status})`);
  }
  const data = (await res.json()) as Array<{
    display_name: string;
    lat: string;
    lon: string;
    type?: string;
  }>;

  return data.map((item) => ({
    displayName: item.display_name,
    lat: parseFloat(item.lat),
    lng: parseFloat(item.lon),
    type: item.type ?? 'place',
  }));
}

const reverseCache = new Map<string, string>();

export async function reverseGeocodePlaceLabel(lat: number, lng: number): Promise<string | null> {
  const key = `${lat.toFixed(2)},${lng.toFixed(2)}`;
  if (reverseCache.has(key)) return reverseCache.get(key) ?? null;

  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&lat=${lat.toFixed(
      4
    )}&lon=${lng.toFixed(4)}`;
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      address?: {
        city?: string;
        town?: string;
        village?: string;
        state_district?: string;
        state?: string;
      };
      name?: string;
    };
    const addr = data.address ?? {};
    const city = addr.city || addr.town || addr.village || addr.state_district || data.name;
    const label = [city, addr.state].filter(Boolean).join(', ');
    if (label) {
      reverseCache.set(key, label);
      return label;
    }
    return null;
  } catch {
    return null;
  }
}

