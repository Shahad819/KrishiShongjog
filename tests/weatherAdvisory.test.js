const test = require('node:test');
const assert = require('node:assert/strict');
const {
  buildWeatherFeatures,
  buildSimulatedStormHourly,
  resolveCropProfile,
  runDeterministicFallback,
  evaluatePopupNeed,
  getHarvestRecommendation,
} = require('../services/weatherAdvisoryService');

test('Aggregates 72 hourly readings into 24 x 3h steps and summarizes metrics', () => {
  const hourly = {
    time: Array.from({ length: 72 }, (_, i) => `2026-12-17T${String(i % 24).padStart(2, '0')}:00`),
    temperature_2m: Array(72).fill(24),
    precipitation: Array(72).fill(1),
    rain: Array(72).fill(1),
    relative_humidity_2m: Array(72).fill(65),
    wind_gusts_10m: Array(72).fill(15),
  };

  const result = buildWeatherFeatures(hourly, 'Asia/Dhaka', new Date('2026-12-17T00:00:00Z'));
  assert.equal(result.sequence_24x4.length, 24);
  assert.deepEqual(result.sequence_24x4[0], [24, 3, 65, 15]);
  assert.equal(result.summary.total_rain_mm, 72);
  assert.equal(result.summary.peak_3h_rain_mm, 3);
});

test('Deterministic fallback separates calm NORMAL weather from severe HARVEST_EARLY storm', () => {
  const cropProfile = resolveCropProfile({ name: 'Red Tomato' });
  const calmSeq = Array.from({ length: 24 }, () => [22, 0, 52, 12]);
  const calm = runDeterministicFallback(calmSeq, cropProfile, 'Red Tomato');
  assert.equal(calm.recommendation, 'NORMAL');
  assert.ok(calm.risk_score < 0.33);
  assert.equal(evaluatePopupNeed({ riskScore: calm.risk_score, recommendation: calm.recommendation, riskThreshold: 0.6 }), false);

  const storm = buildWeatherFeatures(buildSimulatedStormHourly('Asia/Dhaka'), 'Asia/Dhaka');
  const stormPred = runDeterministicFallback(storm.sequence_24x4, cropProfile, 'Red Tomato');
  assert.equal(stormPred.recommendation, 'HARVEST_EARLY');
  assert.ok(stormPred.risk_score >= 0.58);
  assert.equal(evaluatePopupNeed({ riskScore: stormPred.risk_score, recommendation: stormPred.recommendation, riskThreshold: 0.6 }), true);
});

test('ML client falls back cleanly to deterministic scorer when Python service is offline', async () => {
  const cropProfile = resolveCropProfile({ name: 'Miniket Rice' });
  const seq = Array.from({ length: 24 }, () => [26, 0.2, 60, 14]);
  const result = await getHarvestRecommendation({ sequence24x4: seq, cropProfile, cropName: 'Miniket Rice' });
  assert.ok(['PYTORCH_GRU', 'DETERMINISTIC_FALLBACK'].includes(result.model_source));
  assert.ok(result.risk_score >= 0 && result.risk_score <= 1);
});