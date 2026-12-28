const DEFAULT_ML_URL = (process.env.ML_SERVICE_URL || 'http://127.0.0.1:8001').replace(/\/$/, '');

const PRESET_REGIONS = [
  { id: 'bogura', name: 'Bogura Agricultural Zone', district: 'Bogura', latitude: 24.8465, longitude: 89.3773, timezone: 'Asia/Dhaka' },
  { id: 'dhaka', name: 'Dhaka Central Region', district: 'Dhaka', latitude: 23.8103, longitude: 90.4125, timezone: 'Asia/Dhaka' },
  { id: 'rajshahi', name: 'Rajshahi Barind Belt', district: 'Rajshahi', latitude: 24.3745, longitude: 88.6042, timezone: 'Asia/Dhaka' },
  { id: 'rangpur', name: 'Rangpur Northern Basin', district: 'Rangpur', latitude: 25.7439, longitude: 89.2752, timezone: 'Asia/Dhaka' },
  { id: 'chattogram', name: 'Chattogram Coastal Zone', district: 'Chattogram', latitude: 22.3569, longitude: 91.7832, timezone: 'Asia/Dhaka' },
  { id: 'sylhet', name: 'Sylhet Haor Basin', district: 'Sylhet', latitude: 24.8949, longitude: 91.8687, timezone: 'Asia/Dhaka' },
];

const CROP_PROFILES = [
  { match: ['rice', 'miniket', 'paddy', 'brri', 'dhan'], profile: { max_safe_temp_c: 36, rain_sensitivity: 0.7, humidity_sensitivity: 0.6, wind_sensitivity: 0.85, perishability: 0.35 } },
  { match: ['potato', 'alu'], profile: { max_safe_temp_c: 31, rain_sensitivity: 0.85, humidity_sensitivity: 0.85, wind_sensitivity: 0.45, perishability: 0.65 } },
  { match: ['tomato'], profile: { max_safe_temp_c: 30, rain_sensitivity: 0.9, humidity_sensitivity: 0.95, wind_sensitivity: 0.7, perishability: 0.95 } },
  { match: ['onion', 'peyaj'], profile: { max_safe_temp_c: 33, rain_sensitivity: 0.8, humidity_sensitivity: 0.9, wind_sensitivity: 0.5, perishability: 0.6 } },
  { match: ['chili', 'chilli', 'morich'], profile: { max_safe_temp_c: 33, rain_sensitivity: 0.85, humidity_sensitivity: 0.8, wind_sensitivity: 0.65, perishability: 0.8 } },
];

const DEFAULT_PROFILE = {
  max_safe_temp_c: 33,
  rain_sensitivity: 0.75,
  humidity_sensitivity: 0.75,
  wind_sensitivity: 0.65,
  perishability: 0.6,
};

function round2(n) {
  return Number(Number(n).toFixed(2));
}

function round3(n) {
  return Number(Number(n).toFixed(3));
}

function resolveCropProfile(crop) {
  const text = `${crop?.name || ''} ${crop?.category || ''}`.toLowerCase();
  for (const entry of CROP_PROFILES) {
    if (entry.match.some((k) => text.includes(k))) {
      return { ...entry.profile };
    }
  }
  return { ...DEFAULT_PROFILE };
}

function isAdvisoryPoolEligible(advisory) {
  if (!advisory) return false;
  return (
    Boolean(advisory.popup_required) ||
    advisory.recommendation === 'HARVEST_EARLY' ||
    Number(advisory.risk_score) >= Number(advisory.risk_threshold)
  );
}

function formatLocalHour(date, timezone = 'Asia/Dhaka') {
  try {
    const formatted = new Intl.DateTimeFormat('sv-SE', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hour12: false,
    }).format(date);
    return formatted.replace(' ', 'T') + ':00';
  } catch {
    return date.toISOString().slice(0, 13) + ':00';
  }
}

/**
 * Slices the next 72 hours from Open-Meteo hourly arrays and aggregates into
 * 24 x 3-hour blocks: [temp_c_mean, rain_3h_sum_mm, humidity_pct_mean, wind_gust_kmh_max].
 */
function buildWeatherFeatures(hourly, timezone = 'Asia/Dhaka', nowDate = new Date()) {
  const times = hourly?.time || [];
  const temps = hourly?.temperature_2m || [];
  const precips = hourly?.precipitation || [];
  const rains = hourly?.rain || [];
  const hums = hourly?.relative_humidity_2m || [];
  const winds = hourly?.wind_gusts_10m || [];

  const available = Math.min(times.length, temps.length, hums.length, winds.length);
  if (available < 72) {
    throw new Error(`Open-Meteo returned only ${available} hourly records; at least 72 are required.`);
  }

  const currentHourKey = formatLocalHour(nowDate, timezone);
  let startIdx = times.findIndex((t) => String(t) >= currentHourKey);
  if (startIdx < 0 || startIdx + 72 > available) startIdx = 0;

  const t72 = temps.slice(startIdx, startIdx + 72).map((v) => Number(v ?? 0));
  const p72 = Array.from({ length: 72 }, (_, i) => Number(precips[startIdx + i] ?? 0));
  const r72 = Array.from({ length: 72 }, (_, i) => Number(rains[startIdx + i] ?? p72[i] ?? 0));
  const h72 = hums.slice(startIdx, startIdx + 72).map((v) => Number(v ?? 0));
  const w72 = winds.slice(startIdx, startIdx + 72).map((v) => Number(v ?? 0));

  const sequence_24x4 = [];
  for (let step = 0; step < 24; step += 1) {
    const s = step * 3;
    const e = s + 3;
    const avgTemp = (t72[s] + t72[s + 1] + t72[s + 2]) / 3;
    const rainSum = Math.max(
      p72[s] + p72[s + 1] + p72[s + 2],
      r72[s] + r72[s + 1] + r72[s + 2]
    );
    const avgHum = (h72[s] + h72[s + 1] + h72[s + 2]) / 3;
    const maxWind = Math.max(...w72.slice(s, e));
    sequence_24x4.push([round2(avgTemp), round2(rainSum), round2(avgHum), round2(maxWind)]);
  }

  const totalPrecip = p72.reduce((a, b) => a + b, 0);
  const totalRain = r72.reduce((a, b) => a + b, 0);
  const peak3hRain = Math.max(...sequence_24x4.map((row) => row[1]));
  const avgTempAll = t72.reduce((a, b) => a + b, 0) / 72;
  const maxTempAll = Math.max(...t72);
  const avgHumAll = h72.reduce((a, b) => a + b, 0) / 72;
  const maxWindAll = Math.max(...w72);

  return {
    forecast_start: String(times[startIdx]),
    forecast_end: String(times[startIdx + 71]),
    sequence_24x4,
    summary: {
      avg_temp_c: round2(avgTempAll),
      max_temp_c: round2(maxTempAll),
      total_precipitation_mm: round2(totalPrecip),
      total_rain_mm: round2(totalRain),
      peak_3h_rain_mm: round2(peak3hRain),
      avg_humidity_pct: round2(avgHumAll),
      max_wind_gust_kmh: round2(maxWindAll),
    },
  };
}

/**
 * Generates an explicit monsoon storm fixture strictly when the user opts into Demo Simulation.
 */
function buildSimulatedStormHourly(timezone = 'Asia/Dhaka') {
  const now = new Date();
  const time = [];
  const temperature_2m = [];
  const precipitation = [];
  const rain = [];
  const relative_humidity_2m = [];
  const wind_gusts_10m = [];

  for (let i = 0; i < 72; i += 1) {
    const dt = new Date(now.getTime() + i * 3600 * 1000);
    time.push(formatLocalHour(dt, timezone));
    const wave = Math.exp(-0.5 * ((i - 30) / 10) ** 2);
    temperature_2m.push(round2(27 + 2.5 * Math.sin(i / 4) - 2 * wave));
    const mm = round2(0.8 + 4.8 * wave);
    precipitation.push(mm);
    rain.push(mm);
    relative_humidity_2m.push(round2(Math.min(99, 82 + 14 * wave)));
    wind_gusts_10m.push(round2(28 + 38 * wave));
  }
  return { time, temperature_2m, precipitation, rain, relative_humidity_2m, wind_gusts_10m };
}

async function fetchOpenMeteoForecast({ latitude, longitude, timezone = 'Asia/Dhaka' }) {
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.searchParams.set('latitude', String(latitude));
  url.searchParams.set('longitude', String(longitude));
  url.searchParams.set('hourly', 'temperature_2m,precipitation,rain,relative_humidity_2m,wind_gusts_10m');
  url.searchParams.set('timezone', timezone);
  url.searchParams.set('forecast_days', '4');

  const res = await fetch(url.toString(), { signal: AbortSignal.timeout(8000) });
  if (!res.ok) {
    throw new Error(`Open-Meteo HTTP ${res.status}`);
  }
  const payload = await res.json();
  if (!payload?.hourly) {
    throw new Error('Open-Meteo response did not include hourly forecast data.');
  }
  return buildWeatherFeatures(payload.hourly, timezone);
}

/**
 * Pure deterministic fallback mirroring ml_service/crop_profiles.py agronomic thresholds.
 */
function runDeterministicFallback(sequence24x4, cropProfile, cropName = 'Crop', fallbackReason = null) {
  const totalRain72h = sequence24x4.reduce((s, r) => s + Number(r[1]), 0);
  const peakRain3h = Math.max(...sequence24x4.map((r) => Number(r[1])));
  const maxWind = Math.max(...sequence24x4.map((r) => Number(r[3])));
  const avgHumidity = sequence24x4.reduce((s, r) => s + Number(r[2]), 0) / sequence24x4.length;
  const maxTemp = Math.max(...sequence24x4.map((r) => Number(r[0])));

  const {
    max_safe_temp_c: maxSafeTemp,
    rain_sensitivity: rainSens,
    humidity_sensitivity: humSens,
    wind_sensitivity: windSens,
    perishability,
  } = cropProfile;

  const rainStress = Math.min(1, (totalRain72h / 55) * 0.65 + (peakRain3h / 20) * 0.35) * rainSens;
  const windStress = Math.min(1, Math.max(0, (maxWind - 25) / 45)) * windSens;
  const humStress = Math.min(1, Math.max(0, (avgHumidity - 68) / 28)) * (0.6 * humSens + 0.4 * perishability);
  const heatStress = Math.min(1, Math.max(0, (maxTemp - maxSafeTemp) / 10)) * (0.5 + 0.5 * perishability);
  const rotBonus = totalRain72h >= 20 && avgHumidity >= 80 ? 0.12 * perishability : 0;

  const riskScore = round3(
    Math.min(1, Math.max(0, 0.38 * rainStress + 0.27 * windStress + 0.23 * humStress + 0.12 * heatStress + rotBonus))
  );

  let recommendation = 'NORMAL';
  let probabilities = { NORMAL: 0.78, HOLD: 0.17, HARVEST_EARLY: 0.05 };
  if (riskScore >= 0.58) {
    recommendation = 'HARVEST_EARLY';
    probabilities = { NORMAL: 0.05, HOLD: 0.18, HARVEST_EARLY: 0.77 };
  } else if (riskScore >= 0.33) {
    recommendation = 'HOLD';
    probabilities = { NORMAL: 0.22, HOLD: 0.63, HARVEST_EARLY: 0.15 };
  }

  return {
    recommendation,
    risk_score: riskScore,
    probabilities,
    model_source: 'DETERMINISTIC_FALLBACK',
    model_version: 'rule-fallback-v1.0',
    fallback_reason: fallbackReason,
    explanation:
      `Deterministic fallback evaluated 72h forecast for ${cropName} ` +
      `(rain ${totalRain72h.toFixed(1)} mm, avg humidity ${avgHumidity.toFixed(0)}%, peak gust ${maxWind.toFixed(0)} km/h, max ${maxTemp.toFixed(1)}°C) ` +
      `-> ${recommendation} (risk ${riskScore.toFixed(2)}).`,
  };
}

function evaluatePopupNeed({ riskScore, recommendation, riskThreshold = 0.6 }) {
  return Number(riskScore) >= Number(riskThreshold) || recommendation === 'HARVEST_EARLY';
}

async function getHarvestRecommendation({ sequence24x4, cropProfile, cropName = 'Crop' }) {
  try {
    const res = await fetch(`${DEFAULT_ML_URL}/predict`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sequence_24x4: sequence24x4,
        crop_profile: cropProfile,
        crop_name: cropName,
      }),
      signal: AbortSignal.timeout(2500),
    });

    if (!res.ok) {
      throw new Error(`ML service HTTP ${res.status}`);
    }
    const data = await res.json();
    if (!['NORMAL', 'HOLD', 'HARVEST_EARLY'].includes(data.recommendation) || !Number.isFinite(data.risk_score)) {
      throw new Error('Malformed ML service response.');
    }

    return {
      recommendation: data.recommendation,
      risk_score: round3(Math.min(1, Math.max(0, data.risk_score))),
      probabilities: data.probabilities || { NORMAL: 0, HOLD: 0, HARVEST_EARLY: 0 },
      model_source: 'PYTORCH_GRU',
      model_version: data.model_version || 'gru-weather-v1.0',
      fallback_reason: null,
      explanation: data.explanation || `PyTorch GRU returned ${data.recommendation}.`,
    };
  } catch (err) {
    return runDeterministicFallback(
      sequence24x4,
      cropProfile,
      cropName,
      `ML service unavailable (${err.message})`
    );
  }
}

async function checkMlServiceHealth() {
  try {
    const res = await fetch(`${DEFAULT_ML_URL}/health`, { signal: AbortSignal.timeout(1000) });
    if (!res.ok) return { online: false, model_loaded: false, url: DEFAULT_ML_URL };
    const data = await res.json();
    return {
      online: true,
      model_loaded: Boolean(data.model_loaded),
      model_meta: data.model_meta || null,
      url: DEFAULT_ML_URL,
    };
  } catch {
    return { online: false, model_loaded: false, url: DEFAULT_ML_URL };
  }
}

module.exports = {
  PRESET_REGIONS,
  resolveCropProfile,
  buildWeatherFeatures,
  buildSimulatedStormHourly,
  fetchOpenMeteoForecast,
  runDeterministicFallback,
  evaluatePopupNeed,
  getHarvestRecommendation,
  checkMlServiceHealth,
  isAdvisoryPoolEligible,
};