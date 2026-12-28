const test = require('node:test');
const assert = require('node:assert/strict');

const Counter = require('../models/Counter');
const Crop = require('../models/Crop');
const CropListing = require('../models/CropListing');
const Hub = require('../models/Hub');
const User = require('../models/User');
const WeatherForecastSnapshot = require('../models/WeatherForecastSnapshot');
const WeatherAdvisory = require('../models/WeatherAdvisory');
const BuyerDemandPool = require('../models/BuyerDemandPool');
const BuyerReservation = require('../models/BuyerReservation');
const { allowRoles } = require('../middlewares/authMiddleware');
const {
  buildWeatherFeatures,
  fetchOpenMeteoForecast,
  getHarvestRecommendation,
  evaluatePopupNeed,
} = require('../services/weatherAdvisoryService');
const weatherController = require('../controllers/weatherController');

function queryResult(value) {
  const q = {
    populate: () => q,
    select: () => q,
    sort: () => q,
    limit: () => q,
    lean: async () => value,
    then: (resolve, reject) => Promise.resolve(value).then(resolve, reject),
  };
  return q;
}

function makeRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

function makeHourlyPayload(hours = 72) {
  const time = [];
  const temperature_2m = [];
  const precipitation = [];
  const rain = [];
  const relative_humidity_2m = [];
  const wind_gusts_10m = [];
  const start = Date.now();
  for (let i = 0; i < hours; i += 1) {
    time.push(new Date(start + i * 3600 * 1000).toISOString().slice(0, 16));
    temperature_2m.push(28);
    precipitation.push(2.5);
    rain.push(2.5);
    relative_humidity_2m.push(86);
    wind_gusts_10m.push(45);
  }
  return { time, temperature_2m, precipitation, rain, relative_humidity_2m, wind_gusts_10m };
}

test('Open-Meteo parser builds 24x4 blocks and handles HTTP errors', async (t) => {
  const parsed = buildWeatherFeatures(makeHourlyPayload(72), 'Asia/Dhaka');
  assert.equal(parsed.sequence_24x4.length, 24);
  assert.equal(parsed.sequence_24x4[0].length, 4);
  assert.equal(parsed.summary.total_rain_mm, 180);

  assert.throws(() => buildWeatherFeatures(makeHourlyPayload(24), 'Asia/Dhaka'), /at least 72/);

  t.mock.method(global, 'fetch', async () => ({ ok: false, status: 503 }));
  await assert.rejects(
    () => fetchOpenMeteoForecast({ latitude: 24.85, longitude: 89.38 }),
    /Open-Meteo HTTP 503/
  );
});

test('Recommendation uses PyTorch GRU when online and falls back when malformed or offline', async (t) => {
  const seq = buildWeatherFeatures(makeHourlyPayload(72), 'Asia/Dhaka').sequence_24x4;
  const profile = {
    max_safe_temp_c: 30,
    rain_sensitivity: 0.9,
    humidity_sensitivity: 0.95,
    wind_sensitivity: 0.7,
    perishability: 0.95,
  };

  const fetchMock = t.mock.method(global, 'fetch', async () => ({
    ok: true,
    json: async () => ({
      recommendation: 'HARVEST_EARLY',
      risk_score: 0.81,
      probabilities: { NORMAL: 0.04, HOLD: 0.15, HARVEST_EARLY: 0.81 },
      model_version: 'gru-weather-v1.0',
    }),
  }));

  const gruRes = await getHarvestRecommendation({ sequence24x4: seq, cropProfile: profile, cropName: 'Red Tomato' });
  assert.equal(gruRes.model_source, 'PYTORCH_GRU');
  assert.equal(gruRes.risk_score, 0.81);

  fetchMock.mock.mockImplementation(async () => ({
    ok: true,
    json: async () => ({ recommendation: 'HOLD', risk_score: null }),
  }));
  const malformedRes = await getHarvestRecommendation({ sequence24x4: seq, cropProfile: profile, cropName: 'Red Tomato' });
  assert.equal(malformedRes.model_source, 'DETERMINISTIC_FALLBACK');

  fetchMock.mock.mockImplementation(async () => {
    throw new Error('ECONNREFUSED');
  });
  const offlineRes = await getHarvestRecommendation({ sequence24x4: seq, cropProfile: profile, cropName: 'Red Tomato' });
  assert.equal(offlineRes.model_source, 'DETERMINISTIC_FALLBACK');
  assert.match(offlineRes.fallback_reason, /ECONNREFUSED/);

  assert.equal(evaluatePopupNeed({ riskScore: 0.25, recommendation: 'NORMAL', riskThreshold: 0.6 }), false);
  assert.equal(evaluatePopupNeed({ riskScore: 0.62, recommendation: 'HOLD', riskThreshold: 0.6 }), true);
  assert.equal(evaluatePopupNeed({ riskScore: 0.4, recommendation: 'HARVEST_EARLY', riskThreshold: 0.6 }), true);
});

test('generateAdvisory rejects missing hub, farmer spoofing, and admin without farmerId', async (t) => {
  const cropId = '650000000000000000000001';
  const farmerA = '650000000000000000000010';
  const farmerB = '650000000000000000000011';
  const adminId = '650000000000000000000099';
  const hubId = '650000000000000000000020';

  const resNoHub = makeRes();
  await weatherController.generateAdvisory(
    { user: { _id: farmerA, role: 'FARMER' }, body: { cropId }, app: { get: () => null } },
    resNoHub,
    (err) => { throw err; }
  );
  assert.equal(resNoHub.statusCode, 400);

  const resSpoof = makeRes();
  await weatherController.generateAdvisory(
    { user: { _id: farmerA, role: 'FARMER' }, body: { cropId, hubId, farmerId: farmerB }, app: { get: () => null } },
    resSpoof,
    (err) => { throw err; }
  );
  assert.equal(resSpoof.statusCode, 403);

  const resAdminNoFarmer = makeRes();
  await weatherController.generateAdvisory(
    { user: { _id: adminId, role: 'ADMIN' }, body: { cropId, hubId }, app: { get: () => null } },
    resAdminNoFarmer,
    (err) => { throw err; }
  );
  assert.equal(resAdminNoFarmer.statusCode, 400);

  // Confirm valid farmer call persists req.user._id and chosen hubId
  let savedAdvisory = null;
  t.mock.method(global, 'fetch', async () => { throw new Error('offline'); });
  t.mock.method(Crop, 'findById', () => queryResult({ _id: cropId, crop_id: 'CRP-1', name: 'Red Tomato' }));
  t.mock.method(User, 'findOne', () => queryResult({ _id: farmerA, user_id: 'USR-1', name: 'Farmer A', role: 'FARMER' }));
  t.mock.method(Hub, 'findOne', () => queryResult({ _id: hubId, hub_id: 'HUB-1', name: 'Bogura Hub', is_active: true }));
  t.mock.method(Counter, 'getNextId', async (_k, prefix) => `${prefix}001`);
  t.mock.method(WeatherForecastSnapshot, 'create', async (doc) => ({ _id: '650000000000000000000030', ...doc }));
  t.mock.method(WeatherAdvisory, 'findOne', () => queryResult(null));
  t.mock.method(WeatherAdvisory, 'create', async (doc) => {
    savedAdvisory = { _id: '650000000000000000000040', ...doc };
    return savedAdvisory;
  });
  t.mock.method(WeatherAdvisory, 'findById', () => queryResult(savedAdvisory));

  const resOk = makeRes();
  await weatherController.generateAdvisory(
    { user: { _id: farmerA, role: 'FARMER' }, body: { cropId, hubId, simulate_storm: true }, app: { get: () => null } },
    resOk,
    (err) => { throw err; }
  );
  assert.equal(resOk.statusCode, 201);
  assert.equal(savedAdvisory.farmer, farmerA);
  assert.equal(savedAdvisory.hub, hubId);
});

test('recordDecision blocks calm forecasts, non-owners, and non-farmer roles', async (t) => {
  const farmerA = '650000000000000000000010';
  const farmerB = '650000000000000000000011';

  const calmDoc = {
    advisory_id: 'ADV-100',
    farmer: { _id: farmerA, user_id: 'USR-A', name: 'Farmer A' },
    crop: { _id: '650000000000000000000001', crop_id: 'CRP-1', name: 'Red Tomato' },
    risk_score: 0.15,
    risk_threshold: 0.6,
    recommendation: 'NORMAL',
    popup_required: false,
    demand_pool_created: false,
    delivery_window: 'WINDOW-2026-W1',
    save: async () => {},
  };

  t.mock.method(WeatherAdvisory, 'findOne', () => queryResult(calmDoc));
  const createPoolSpy = t.mock.method(BuyerDemandPool, 'create', async () => {
    throw new Error('Should not create a pool for NORMAL forecast');
  });

  const resCalm = makeRes();
  await weatherController.recordDecision(
    { params: { advisoryId: 'ADV-100' }, user: { _id: farmerA, role: 'FARMER' }, body: { decision: 'CREATE_DEMAND_POOL' }, app: { get: () => null } },
    resCalm,
    (err) => { throw err; }
  );
  assert.equal(resCalm.statusCode, 400);
  assert.equal(resCalm.body.code, 'POOL_NOT_REQUIRED');
  assert.equal(createPoolSpy.mock.callCount(), 0);

  const resOtherFarmer = makeRes();
  await weatherController.recordDecision(
    { params: { advisoryId: 'ADV-100' }, user: { _id: farmerB, role: 'FARMER' }, body: { decision: 'HOLD' }, app: { get: () => null } },
    resOtherFarmer,
    (err) => { throw err; }
  );
  assert.equal(resOtherFarmer.statusCode, 403);

  const resAdmin = makeRes();
  await weatherController.recordDecision(
    { params: { advisoryId: 'ADV-100' }, user: { _id: '650000000000000000000099', role: 'ADMIN' }, body: { decision: 'HOLD' }, app: { get: () => null } },
    resAdmin,
    (err) => { throw err; }
  );
  assert.equal(resAdmin.statusCode, 403);
});

test('recordDecision creates real BuyerDemandPool with ObjectId pool_id, scopes duplicates per farmer, and rolls back on 11000', async (t) => {
  const farmerA = '650000000000000000000010';
  const cropId = '650000000000000000000001';
  const listingId = '650000000000000000000050';
  let capturedDupFilter = null;
  let createdPoolDoc = null;
  let deletedPoolFilter = null;

  const eligibleDoc = {
    _id: '650000000000000000000040',
    advisory_id: 'ADV-200',
    farmer: { _id: farmerA, user_id: 'USR-A', name: 'Farmer A' },
    crop: { _id: cropId, crop_id: 'CRP-1', name: 'Red Tomato' },
    hub: { _id: '650000000000000000000020', hub_id: 'HUB-1', name: 'Bogura Hub' },
    region_name: 'Bogura Agricultural Zone',
    delivery_window: 'WINDOW-2026-W1',
    risk_score: 0.78,
    risk_threshold: 0.6,
    recommendation: 'HARVEST_EARLY',
    popup_required: true,
    demand_pool_created: false,
    save: async () => {},
  };

  // Match buyerDemandPoolController.js: pool_id must use ObjectId, not Counter.getNextId
  t.mock.method(Counter, 'getNextId', async () => {
    throw new Error('recordDecision should generate pool_id with ObjectId, not Counter.getNextId');
  });
  t.mock.method(WeatherAdvisory, 'findOne', (filter) => {
    if (filter.advisory_id) return queryResult(eligibleDoc);
    capturedDupFilter = filter;
    return queryResult(null);
  });
  t.mock.method(CropListing, 'findById', () =>
    queryResult({
      _id: listingId,
      listing_id: 'LST-001',
      farmer: farmerA,
      crop: { _id: cropId, crop_id: 'CRP-1', name: 'Red Tomato' },
      hub: { _id: '650000000000000000000020', hub_id: 'HUB-1', name: 'Bogura Hub' },
      available_kg: 600,
      asking_price_bdt: 45,
      status: 'AVAILABLE',
    })
  );
  t.mock.method(BuyerDemandPool, 'findOne', () => queryResult(null));
  t.mock.method(BuyerDemandPool, 'create', async (doc) => {
    createdPoolDoc = { _id: '650000000000000000000060', ...doc };
    return createdPoolDoc;
  });

  const futureIso = new Date(Date.now() + 48 * 3600 * 1000).toISOString();
  const resCreated = makeRes();
  await weatherController.recordDecision(
    {
      params: { advisoryId: 'ADV-200' },
      user: { _id: farmerA, role: 'FARMER' },
      body: { decision: 'CREATE_DEMAND_POOL', listingId, targetPriceBdt: 44, minimumQuantityKg: 400, deadline: futureIso },
      app: { get: () => null },
    },
    resCreated,
    (err) => { throw err; }
  );

  assert.equal(resCreated.statusCode, 201);
  assert.equal(capturedDupFilter.farmer, farmerA);
  assert.equal(capturedDupFilter.crop, cropId);
  assert.equal(capturedDupFilter.delivery_window, 'WINDOW-2026-W1');
  assert.equal(capturedDupFilter.demand_pool_created, true);
  assert.match(createdPoolDoc.pool_id, /^POOL-[a-f0-9]{24}$/i);
  assert.equal(createdPoolDoc.source, 'WEATHER_ADVISORY');
  assert.equal(createdPoolDoc.status, 'OPEN');
  assert.equal(createdPoolDoc.farmer_confirmed, true);
  assert.equal(createdPoolDoc.minimum_buyers, 3);
  assert.equal(createdPoolDoc.delivery_window, 'WINDOW-2026-W1');
  assert.equal(eligibleDoc.demand_pool, createdPoolDoc._id);
  assert.equal(eligibleDoc.demand_pool_confirmation.reference_id, createdPoolDoc.pool_id);
  assert.equal(eligibleDoc.demand_pool_confirmation.pool_id, createdPoolDoc.pool_id);
  assert.equal(eligibleDoc.demand_pool_confirmation.demand_pool_id, createdPoolDoc._id);

  // Verify rollback if advisory.save() hits a duplicate-key race (11000)
  eligibleDoc.demand_pool_created = false;
  eligibleDoc.save = async () => {
    const err = new Error('Duplicate key');
    err.code = 11000;
    throw err;
  };
  t.mock.method(BuyerDemandPool, 'deleteOne', async (filter) => {
    deletedPoolFilter = filter;
  });

  const resRace = makeRes();
  await weatherController.recordDecision(
    {
      params: { advisoryId: 'ADV-200' },
      user: { _id: farmerA, role: 'FARMER' },
      body: { decision: 'CREATE_DEMAND_POOL', listingId, targetPriceBdt: 44, minimumQuantityKg: 400, deadline: futureIso },
      app: { get: () => null },
    },
    resRace,
    (err) => { throw err; }
  );
  assert.equal(resRace.statusCode, 409);
  assert.equal(resRace.body.code, 'DUPLICATE_CROP_WINDOW_POOL');
  assert.deepEqual(deletedPoolFilter, { _id: '650000000000000000000060' });
});

test('getAdvisories keeps marketplace price locks separate from weather pools_created KPI', async (t) => {
  t.mock.method(WeatherAdvisory, 'find', () => queryResult([]));
  t.mock.method(BuyerDemandPool, 'find', () =>
    queryResult([
      {
        _id: '650000000000000000000070',
        pool_id: 'POOL-LOCKED-1',
        status: 'PRICE_LOCKED',
        target_price_bdt: 50,
        total_quantity_kg: 500,
        total_buyers: 3,
        listing: {
          delivery_window: 'WINDOW-2026-W1',
          crop: { crop_id: 'CRP-1', name: 'Red Tomato' },
          farmer: { _id: '650000000000000000000010', user_id: 'USR-A', name: 'Farmer A', district: 'Bogura' },
          hub: { hub_id: 'HUB-1', name: 'Bogura Hub', district: 'Bogura' },
        },
      },
    ])
  );
  t.mock.method(BuyerReservation, 'find', () => queryResult([]));

  const res = makeRes();
  await weatherController.getAdvisories(
    { user: { _id: '650000000000000000000099', role: 'ADMIN' } },
    res,
    (err) => { throw err; }
  );

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.kpis.pools_created, 0);
  assert.equal(res.body.data.kpis.marketplace_price_locked, 1);
  assert.equal(res.body.data.weather_confirmations.length, 0);
  assert.equal(res.body.data.marketplace_price_locks.length, 1);
});

test('Weather RBAC middleware matches route access rules', () => {
  const weatherGuard = allowRoles('FARMER', 'ADMIN', 'HUB_MANAGER');
  for (const role of ['FARMER', 'ADMIN', 'HUB_MANAGER']) {
    let passed = false;
    weatherGuard({ user: { role } }, makeRes(), () => { passed = true; });
    assert.equal(passed, true);
  }
  const buyerRes = makeRes();
  let buyerPassed = false;
  weatherGuard({ user: { role: 'BUYER' } }, buyerRes, () => { buyerPassed = true; });
  assert.equal(buyerPassed, false);
  assert.equal(buyerRes.statusCode, 403);

  const decisionGuard = allowRoles('FARMER');
  let farmerPassed = false;
  decisionGuard({ user: { role: 'FARMER' } }, makeRes(), () => { farmerPassed = true; });
  assert.equal(farmerPassed, true);

  for (const role of ['ADMIN', 'HUB_MANAGER', 'BUYER']) {
    const res = makeRes();
    let passed = false;
    decisionGuard({ user: { role } }, res, () => { passed = true; });
    assert.equal(passed, false);
    assert.equal(res.statusCode, 403);
  }
});