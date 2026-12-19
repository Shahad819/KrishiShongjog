const mongoose = require('mongoose');
const Counter = require('../models/Counter');
const Crop = require('../models/Crop');
const Hub = require('../models/Hub');
const User = require('../models/User');
const WeatherForecastSnapshot = require('../models/WeatherForecastSnapshot');
const WeatherAdvisory = require('../models/WeatherAdvisory');
const {
  PRESET_REGIONS,
  resolveCropProfile,
  buildWeatherFeatures,
  buildSimulatedStormHourly,
  fetchOpenMeteoForecast,
  evaluatePopupNeed,
  getHarvestRecommendation,
  checkMlServiceHealth,
} = require('../services/weatherAdvisoryService');

const DEFAULT_RISK_THRESHOLD = Number(process.env.WEATHER_RISK_THRESHOLD ?? 0.6);

// GET /api/v1/weather/meta
exports.getMeta = async (_req, res, next) => {
  try {
    const [crops, farmers, hubs, mlStatus] = await Promise.all([
      Crop.find({}).sort({ name: 1 }).lean(),
      User.find({ role: 'FARMER' }).select('user_id name phone district').sort({ name: 1 }).lean(),
      Hub.find({ is_active: true }).select('hub_id name district latitude longitude').sort({ name: 1 }).lean(),
      checkMlServiceHealth(),
    ]);

    res.json({
      status: 'ok',
      data: {
        regions: PRESET_REGIONS,
        crops,
        farmers,
        hubs,
        default_risk_threshold: DEFAULT_RISK_THRESHOLD,
        ml_service: mlStatus,
      },
    });
  } catch (err) {
    next(err);
  }
};

// GET /api/v1/weather/advisories
exports.getAdvisories = async (req, res, next) => {
  try {
    const [advisories, confirmations] = await Promise.all([
      WeatherAdvisory.find({})
        .populate('crop', 'crop_id name bangla_name category')
        .populate('farmer', 'user_id name district')
        .populate('hub', 'hub_id name district')
        .populate('snapshot', 'snapshot_id source forecast_start forecast_end fetched_at sequence_24x4 summary')
        .sort({ createdAt: -1 })
        .limit(30)
        .lean(),
      WeatherAdvisory.find({ demand_pool_created: true })
        .select('demand_pool_confirmation advisory_id delivery_window region_name')
        .sort({ decision_at: -1 })
        .lean(),
    ]);

    const kpis = {
      total_advisories: advisories.length,
      popup_triggered: advisories.filter((a) => a.popup_required).length,
      held_decisions: advisories.filter((a) => a.farmer_decision === 'HOLD').length,
      pools_created: confirmations.length,
      fallback_count: advisories.filter((a) => a.model_source === 'DETERMINISTIC_FALLBACK').length,
    };

    res.json({
      status: 'ok',
      data: {
        kpis,
        advisories,
        confirmations: confirmations.map((c) => c.demand_pool_confirmation).filter(Boolean),
      },
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/v1/weather/advisories/generate
exports.generateAdvisory = async (req, res, next) => {
  try {
    const {
      region_id = 'bogura',
      latitude,
      longitude,
      timezone = 'Asia/Dhaka',
      region_name,
      district = '',
      cropId,
      farmerId = '',
      hubId = '',
      delivery_window = 'WINDOW-2026-W1',
      risk_threshold = DEFAULT_RISK_THRESHOLD,
      simulate_storm = false,
    } = req.body;

    if (!cropId || !mongoose.Types.ObjectId.isValid(cropId)) {
      return res.status(400).json({ message: 'A valid cropId is required.' });
    }

    const threshold = Number(risk_threshold);
    if (!Number.isFinite(threshold) || threshold < 0 || threshold > 1) {
      return res.status(400).json({ message: 'risk_threshold must be between 0.0 and 1.0.' });
    }

    const preset = PRESET_REGIONS.find((r) => r.id === region_id) || PRESET_REGIONS[0];
    const lat = latitude != null && latitude !== '' ? Number(latitude) : preset.latitude;
    const lon = longitude != null && longitude !== '' ? Number(longitude) : preset.longitude;
    const tz = timezone || preset.timezone;
    const effectiveRegionName = region_name || preset.name;
    const effectiveDistrict = district || preset.district;

    const [crop, farmer, hub] = await Promise.all([
      Crop.findById(cropId).lean(),
      farmerId && mongoose.Types.ObjectId.isValid(farmerId) ? User.findById(farmerId).lean() : Promise.resolve(null),
      hubId && mongoose.Types.ObjectId.isValid(hubId) ? Hub.findById(hubId).lean() : Promise.resolve(null),
    ]);
    if (!crop) return res.status(404).json({ message: 'Crop not found.' });

    // 1. Fetch Open-Meteo /v1/forecast (or explicit demo monsoon override if toggled)
    const features = simulate_storm
      ? buildWeatherFeatures(buildSimulatedStormHourly(tz), tz)
      : await fetchOpenMeteoForecast({ latitude: lat, longitude: lon, timezone: tz });

    const snapshot_id = await Counter.getNextId('weather_snapshot', 'WFS-');
    const snapshot = await WeatherForecastSnapshot.create({
      snapshot_id,
      region_name: effectiveRegionName,
      district: effectiveDistrict,
      hub: hub?._id || null,
      latitude: lat,
      longitude: lon,
      timezone: tz,
      source: simulate_storm ? 'SIMULATED_DEMO' : 'OPEN_METEO',
      forecast_start: features.forecast_start,
      forecast_end: features.forecast_end,
      fetched_at: new Date(),
      summary: features.summary,
      sequence_24x4: features.sequence_24x4,
    });

    // 2. Get Deep Learning recommendation (PyTorch GRU -> Deterministic fallback if offline)
    const cropProfile = resolveCropProfile(crop);
    const prediction = await getHarvestRecommendation({
      sequence24x4: features.sequence_24x4,
      cropProfile,
      cropName: crop.name,
    });

    const popup_required = evaluatePopupNeed({
      riskScore: prediction.risk_score,
      recommendation: prediction.recommendation,
      riskThreshold: threshold,
    });

    // Check if a demand pool confirmation already exists for this crop + window
    const existingPoolDoc = await WeatherAdvisory.findOne({
      crop: crop._id,
      delivery_window: String(delivery_window).trim(),
      demand_pool_created: true,
    }).lean();

    const advisory_id = await Counter.getNextId('weather_advisory', 'ADV-');
    const created = await WeatherAdvisory.create({
      advisory_id,
      snapshot: snapshot._id,
      farmer: farmer?._id || null,
      crop: crop._id,
      hub: hub?._id || null,
      region_name: effectiveRegionName,
      delivery_window: String(delivery_window).trim(),
      risk_score: prediction.risk_score,
      risk_threshold: threshold,
      recommendation: prediction.recommendation,
      model_source: prediction.model_source,
      model_version: prediction.model_version,
      probabilities: prediction.probabilities,
      fallback_reason: prediction.fallback_reason,
      explanation: prediction.explanation,
      weather_summary: features.summary,
      popup_required,
      farmer_decision: 'AWAITING_DECISION',
      demand_pool_created: false,
    });

    const populated = await WeatherAdvisory.findById(created._id)
      .populate('crop', 'crop_id name bangla_name category')
      .populate('farmer', 'user_id name district')
      .populate('hub', 'hub_id name district')
      .populate('snapshot', 'snapshot_id source forecast_start forecast_end fetched_at sequence_24x4 summary')
      .lean();

    req.app.get('io')?.emit('weather:advisory_created', { advisory_id });

    res.status(201).json({
      status: 'ok',
      message: popup_required
        ? `Advisory ${advisory_id}: High risk / ${prediction.recommendation} — farmer decision popup triggered.`
        : `Advisory ${advisory_id}: ${prediction.recommendation} (risk ${prediction.risk_score.toFixed(2)}).`,
      advisory: populated,
      existing_pool_confirmation: existingPoolDoc?.demand_pool_confirmation || null,
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/v1/weather/advisories/:advisoryId/decision
exports.recordDecision = async (req, res, next) => {
  try {
    const { advisoryId } = req.params;
    const { decision, note = '' } = req.body;

    if (!['HOLD', 'CREATE_DEMAND_POOL'].includes(decision)) {
      return res.status(400).json({ message: 'decision must be HOLD or CREATE_DEMAND_POOL.' });
    }

    const advisory = await WeatherAdvisory.findOne({ advisory_id: advisoryId })
      .populate('crop', 'crop_id name')
      .populate('farmer', 'user_id name');

    if (!advisory) {
      return res.status(404).json({ message: `Advisory "${advisoryId}" not found.` });
    }

    if (decision === 'HOLD') {
      if (advisory.demand_pool_created) {
        return res.status(409).json({
          code: 'ALREADY_CREATED',
          message: `Cannot switch to HOLD: demand pool is already created (${advisory.demand_pool_confirmation?.reference_id}).`,
          confirmation: advisory.demand_pool_confirmation,
        });
      }

      advisory.farmer_decision = 'HOLD';
      advisory.decision_at = new Date();
      advisory.decision_note = String(note || 'Farmer chose to hold harvest schedule.').trim();
      advisory.demand_pool_created = false;
      await advisory.save();

      return res.json({
        status: 'ok',
        message: `Advisory ${advisory.advisory_id} marked as HOLD. No demand pool was created.`,
        advisory,
      });
    }

    // CREATE_DEMAND_POOL — strict duplicate prevention (advisory + crop + window)
    if (advisory.demand_pool_created) {
      return res.status(409).json({
        code: 'DUPLICATE_DEMAND_POOL',
        message: `Demand pool is already created for advisory ${advisory.advisory_id} (${advisory.demand_pool_confirmation?.reference_id}).`,
        confirmation: advisory.demand_pool_confirmation,
      });
    }

    const existingForCropWindow = await WeatherAdvisory.findOne({
      crop: advisory.crop._id,
      delivery_window: advisory.delivery_window,
      demand_pool_created: true,
    }).lean();

    if (existingForCropWindow) {
      return res.status(409).json({
        code: 'DUPLICATE_CROP_WINDOW_POOL',
        message: `A demand pool is already created for ${advisory.crop.name} in ${advisory.delivery_window} (ref ${existingForCropWindow.demand_pool_confirmation?.reference_id}).`,
        confirmation: existingForCropWindow.demand_pool_confirmation,
      });
    }

    const reference_id = await Counter.getNextId('demand_pool_confirmation', 'DPC-');
    const confirmation = {
      status: 'DEMAND_POOL_CREATED',
      message: 'Demand pool is created',
      reference_id,
      advisory_id: advisory.advisory_id,
      crop_id: advisory.crop.crop_id,
      crop_name: advisory.crop.name,
      farmer_id: advisory.farmer?.user_id || '',
      farmer_name: advisory.farmer?.name || '',
      delivery_window: advisory.delivery_window,
      region_name: advisory.region_name,
      risk_score: advisory.risk_score,
      recommendation: advisory.recommendation,
      created_at: new Date(),
    };

    advisory.farmer_decision = 'CREATE_DEMAND_POOL';
    advisory.decision_at = new Date();
    advisory.decision_note = String(note || 'Farmer confirmed demand pool creation from advisory popup.').trim();
    advisory.demand_pool_created = true;
    advisory.demand_pool_confirmation = confirmation;
    await advisory.save();

    req.app.get('io')?.emit('weather:demand_pool_confirmed', confirmation);

    return res.json({
      status: 'ok',
      message: `Demand pool is created (${reference_id}) for ${advisory.crop.name} • ${advisory.delivery_window}.`,
      confirmation,
      advisory,
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({
        code: 'DUPLICATE_CROP_WINDOW_POOL',
        message: 'A demand pool is already created for this crop and delivery window.',
      });
    }
    next(err);
  }
};

// GET /api/v1/weather/demand-pool-confirmations (Teammate integration endpoint)
exports.getDemandPoolConfirmations = async (_req, res, next) => {
  try {
    const docs = await WeatherAdvisory.find({ demand_pool_created: true })
      .select('demand_pool_confirmation')
      .sort({ decision_at: -1 })
      .lean();

    res.json({
      status: 'ok',
      integration_note: 'Confirmed advisory handoff hooks for teammate demand pool module.',
      count: docs.length,
      confirmations: docs.map((d) => d.demand_pool_confirmation),
    });
  } catch (err) {
    next(err);
  }
};