const mongoose = require('mongoose');
const Counter = require('../models/Counter');
const Crop = require('../models/Crop');
const CropListing = require('../models/CropListing');
const Hub = require('../models/Hub');
const User = require('../models/User');
const WeatherForecastSnapshot = require('../models/WeatherForecastSnapshot');
const WeatherAdvisory = require('../models/WeatherAdvisory');
const BuyerDemandPool = require('../models/BuyerDemandPool');
const BuyerReservation = require('../models/BuyerReservation');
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
const REQUIRED_MINIMUM_BUYERS = 3;

function isAdvisoryPoolEligible(advisory) {
  if (!advisory) return false;
  return (
    Boolean(advisory.popup_required) ||
    evaluatePopupNeed({
      riskScore: advisory.risk_score,
      recommendation: advisory.recommendation,
      riskThreshold: advisory.risk_threshold,
    })
  );
}

async function findEligibleListingsForAdvisory(advisory) {
  const farmerId = advisory?.farmer?._id || advisory?.farmer;
  const cropId = advisory?.crop?._id || advisory?.crop;
  if (!farmerId || !cropId) return [];

  const activePools = await BuyerDemandPool.find({
    status: { $in: ['OPEN', 'READY_TO_LOCK'] },
  })
    .select('listing')
    .lean();

  const busyListingIds = activePools.map((pool) => pool.listing).filter(Boolean);

  const filter = {
    farmer: farmerId,
    crop: cropId,
    available_kg: { $gt: 0 },
    status: { $ne: 'SOLD_OUT' },
  };
  if (busyListingIds.length) {
    filter._id = { $nin: busyListingIds };
  }

  return CropListing.find(filter)
    .populate('crop', 'crop_id name bangla_name')
    .populate('hub', 'hub_id name district')
    .sort({ createdAt: -1 })
    .lean();
}

// GET /api/v1/weather/meta
exports.getMeta = async (req, res, next) => {
  try {
    const isFarmer = req.user.role === 'FARMER';
    const [crops, farmers, hubs, mlStatus] = await Promise.all([
      Crop.find({}).sort({ name: 1 }).lean(),
      isFarmer
        ? Promise.resolve([
            {
              _id: req.user._id,
              user_id: req.user.user_id,
              name: req.user.name,
              phone: req.user.phone,
              district: req.user.district,
            },
          ])
        : User.find({ role: 'FARMER' }).select('user_id name phone district').sort({ name: 1 }).lean(),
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

// Loads weather-triggered confirmations and marketplace price-locked pools as distinct sources.
async function loadDemandPoolConfirmationFeed({ farmerId = null } = {}) {
  const weatherFilter = {
    demand_pool_created: true,
    demand_pool_confirmation: { $exists: true, $ne: null },
    ...(farmerId ? { farmer: farmerId } : {}),
  };

  const [weatherDocs, lockedPools] = await Promise.all([
    WeatherAdvisory.find(weatherFilter)
      .select('demand_pool demand_pool_confirmation')
      .populate(
        'demand_pool',
        'pool_id status target_price_bdt total_quantity_kg total_buyers minimum_quantity_kg minimum_buyers deadline'
      )
      .sort({ decision_at: -1, createdAt: -1 })
      .lean(),
    BuyerDemandPool.find({ status: 'PRICE_LOCKED' })
      .populate({
        path: 'listing',
        select: 'listing_id crop farmer hub delivery_window grade',
        populate: [
          { path: 'crop', select: 'crop_id name bangla_name' },
          { path: 'farmer', select: 'user_id name district' },
          { path: 'hub', select: 'hub_id name district' },
        ],
      })
      .sort({ price_locked_at: -1, updatedAt: -1 })
      .lean(),
  ]);

  const weatherConfirmations = weatherDocs
    .map((doc) => {
      const confirmation = doc.demand_pool_confirmation;
      if (!confirmation) return null;
      const pool = doc.demand_pool || null;
      return {
        ...confirmation,
        source: 'WEATHER_ADVISORY',
        pool_status: pool?.status || 'OPEN',
        demand_pool_id: confirmation.demand_pool_id || (pool?._id ? String(pool._id) : ''),
        pool_id: confirmation.pool_id || pool?.pool_id || confirmation.reference_id,
        target_price_bdt: Number(pool?.target_price_bdt ?? confirmation.target_price_bdt ?? 0),
        total_quantity_kg: Number(pool?.total_quantity_kg ?? 0),
        total_buyers: Number(pool?.total_buyers ?? 0),
      };
    })
    .filter(Boolean);

  const visibleLockedPools = farmerId
    ? lockedPools.filter(
        (pool) => String(pool.listing?.farmer?._id || pool.listing?.farmer || '') === String(farmerId)
      )
    : lockedPools;

  const poolIds = visibleLockedPools.map((pool) => pool._id);
  const reservations = poolIds.length
    ? await BuyerReservation.find({
        demand_pool: { $in: poolIds },
        status: 'CONFIRMED',
      })
        .populate('buyer', 'user_id name district')
        .populate('delivery_hub', 'hub_id name district')
        .lean()
    : [];

  const reservationsByPool = new Map();
  for (const reservation of reservations) {
    const key = String(reservation.demand_pool);
    if (!reservationsByPool.has(key)) reservationsByPool.set(key, []);
    reservationsByPool.get(key).push(reservation);
  }

  const marketplaceConfirmations = visibleLockedPools.map((pool) => {
    const listing = pool.listing || {};
    const crop = listing.crop || {};
    const farmer = listing.farmer || {};
    const poolReservations = reservationsByPool.get(String(pool._id)) || [];
    const totalQuantityKg = poolReservations.reduce(
      (sum, reservation) => sum + (Number(reservation.quantity_kg) || 0),
      0
    );
    const uniqueBuyerIds = new Set(
      poolReservations
        .filter((reservation) => reservation.buyer?._id || reservation.buyer)
        .map((reservation) => String(reservation.buyer?._id || reservation.buyer))
    );
    const firstReservation = poolReservations[0] || null;

    return {
      source: 'MARKETPLACE_PRICE_LOCK',
      status: 'PRICE_LOCKED',
      pool_status: 'PRICE_LOCKED',
      message: 'Marketplace demand pool successfully price locked',
      reference_id: pool.pool_id || String(pool._id),
      pool_id: pool.pool_id || String(pool._id),
      advisory_id: pool.advisory_id || 'Marketplace purchase',
      demand_pool_id: String(pool._id),
      crop_id: crop.crop_id || String(crop._id || ''),
      crop_name: crop.name || 'Crop',
      farmer_id: farmer.user_id || String(farmer._id || ''),
      farmer_name: farmer.name || '',
      delivery_window: pool.delivery_window || listing.delivery_window || 'Not specified',
      region_name:
        farmer.district ||
        listing.hub?.district ||
        firstReservation?.delivery_hub?.district ||
        'Not specified',
      risk_score: null,
      recommendation: null,
      target_price_bdt: Number(pool.target_price_bdt) || 0,
      total_quantity_kg: Number(pool.total_quantity_kg) || totalQuantityKg,
      total_buyers: Number(pool.total_buyers) || uniqueBuyerIds.size,
      confirmed_reservations: poolReservations.length,
      buyer_names: [...new Set(poolReservations.map((r) => r.buyer?.name).filter(Boolean))],
      price_locked_at: pool.price_locked_at || pool.updatedAt || pool.createdAt,
      created_at: pool.price_locked_at || pool.updatedAt || pool.createdAt,
    };
  });

  return {
    weatherConfirmations,
    marketplaceConfirmations,
    confirmations: [...marketplaceConfirmations, ...weatherConfirmations].sort(
      (a, b) => new Date(b.created_at || b.price_locked_at || 0) - new Date(a.created_at || a.price_locked_at || 0)
    ),
  };
}

// GET /api/v1/weather/advisories
exports.getAdvisories = async (req, res, next) => {
  try {
    const isFarmer = req.user.role === 'FARMER';
    const advisoryFilter = isFarmer ? { farmer: req.user._id } : {};

    const [advisories, feed] = await Promise.all([
      WeatherAdvisory.find(advisoryFilter)
        .populate('crop', 'crop_id name bangla_name category')
        .populate('farmer', 'user_id name district')
        .populate('hub', 'hub_id name district')
        .populate(
          'demand_pool',
          'pool_id status target_price_bdt minimum_quantity_kg total_quantity_kg total_buyers deadline'
        )
        .populate('snapshot', 'snapshot_id source forecast_start forecast_end fetched_at sequence_24x4 summary')
        .sort({ createdAt: -1 })
        .limit(30)
        .lean(),
      loadDemandPoolConfirmationFeed({ farmerId: isFarmer ? req.user._id : null }),
    ]);

    const kpis = {
      total_advisories: advisories.length,
      popup_triggered: advisories.filter((a) => a.popup_required).length,
      held_decisions: advisories.filter((a) => a.farmer_decision === 'HOLD').length,
      pools_created: feed.weatherConfirmations.length,
      marketplace_price_locked: feed.marketplaceConfirmations.length,
      fallback_count: advisories.filter((a) => a.model_source === 'DETERMINISTIC_FALLBACK').length,
    };

    res.json({
      status: 'ok',
      data: {
        kpis,
        advisories,
        confirmations: feed.confirmations,
        weather_confirmations: feed.weatherConfirmations,
        marketplace_price_locks: feed.marketplaceConfirmations,
      },
    });
  } catch (err) {
    next(err);
  }
};

// GET /api/v1/weather/advisories/:advisoryId/eligible-listings
exports.getEligibleListings = async (req, res, next) => {
  try {
    const advisory = await WeatherAdvisory.findOne({ advisory_id: req.params.advisoryId })
      .populate('crop', 'crop_id name')
      .populate('farmer', 'user_id name')
      .lean();

    if (!advisory) {
      return res.status(404).json({ message: `Advisory "${req.params.advisoryId}" not found.` });
    }

    if (
      req.user.role === 'FARMER' &&
      (!advisory.farmer || String(advisory.farmer._id || advisory.farmer) !== String(req.user._id))
    ) {
      return res.status(403).json({ message: 'You can only view eligible listings for your own advisory.' });
    }

    const listings = await findEligibleListingsForAdvisory(advisory);
    return res.json({ status: 'ok', listings });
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

    if (!hubId || !mongoose.Types.ObjectId.isValid(hubId)) {
      return res.status(400).json({ message: 'Please select an active hub.' });
    }

    const isFarmer = req.user.role === 'FARMER';
    let effectiveFarmerId;
    if (isFarmer) {
      if (farmerId && String(farmerId) !== String(req.user._id)) {
        return res.status(403).json({ message: 'Farmers can only generate advisories for their own account.' });
      }
      effectiveFarmerId = req.user._id;
    } else {
      if (!farmerId || !mongoose.Types.ObjectId.isValid(farmerId)) {
        return res.status(400).json({ message: 'A valid farmerId is required.' });
      }
      effectiveFarmerId = farmerId;
    }

    const threshold = Number(risk_threshold);
    if (!Number.isFinite(threshold) || threshold < 0 || threshold > 1) {
      return res.status(400).json({ message: 'risk_threshold must be between 0.0 and 1.0.' });
    }

    const normalizedWindow = String(delivery_window || '').trim();
    if (!normalizedWindow) {
      return res.status(400).json({ message: 'delivery_window is required.' });
    }

    const preset = PRESET_REGIONS.find((r) => r.id === region_id) || PRESET_REGIONS[0];
    const lat = latitude != null && latitude !== '' ? Number(latitude) : preset.latitude;
    const lon = longitude != null && longitude !== '' ? Number(longitude) : preset.longitude;
    const tz = timezone || preset.timezone;
    const effectiveRegionName = region_name || preset.name;
    const effectiveDistrict = district || preset.district;

    const [crop, farmer, hub] = await Promise.all([
      Crop.findById(cropId).lean(),
      User.findOne({ _id: effectiveFarmerId, role: 'FARMER' }).select('_id user_id name district role').lean(),
      Hub.findOne({ _id: hubId, is_active: true }).lean(),
    ]);

    if (!crop) return res.status(404).json({ message: 'Crop not found.' });
    if (!farmer) return res.status(404).json({ message: 'Farmer account not found.' });
    if (!hub) return res.status(404).json({ message: 'Active hub not found.' });

    // 1. Fetch Open-Meteo /v1/forecast (or explicit demo monsoon override if toggled)
    const features = simulate_storm
      ? buildWeatherFeatures(buildSimulatedStormHourly(tz), tz)
      : await fetchOpenMeteoForecast({ latitude: lat, longitude: lon, timezone: tz });

    const snapshot_id = await Counter.getNextId('weather_snapshot', 'WFS-');
    const snapshot = await WeatherForecastSnapshot.create({
      snapshot_id,
      region_name: effectiveRegionName,
      district: effectiveDistrict,
      hub: hub._id,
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

    // 2. Get harvest recommendation (PyTorch GRU -> deterministic fallback if offline)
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

    // Check duplicates strictly for THIS farmer + crop + delivery window
    const existingPoolDoc = await WeatherAdvisory.findOne({
      farmer: farmer._id,
      crop: crop._id,
      delivery_window: normalizedWindow,
      demand_pool_created: true,
    }).lean();

    const advisory_id = await Counter.getNextId('weather_advisory', 'ADV-');
    const created = await WeatherAdvisory.create({
      advisory_id,
      snapshot: snapshot._id,
      farmer: farmer._id,
      crop: crop._id,
      hub: hub._id,
      region_name: effectiveRegionName,
      delivery_window: normalizedWindow,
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
      .populate(
        'demand_pool',
        'pool_id status target_price_bdt minimum_quantity_kg total_quantity_kg total_buyers deadline'
      )
      .populate('snapshot', 'snapshot_id source forecast_start forecast_end fetched_at sequence_24x4 summary')
      .lean();

    req.app.get('io')?.emit('weather:advisory_created', { advisory_id });

    res.status(201).json({
      status: 'ok',
      message: popup_required
        ? `Advisory ${advisory_id}: High risk / ${prediction.recommendation} — farmer decision popup triggered.`
        : `Advisory ${advisory_id}: ${prediction.recommendation} (risk ${prediction.risk_score.toFixed(2)}) — no demand pool trigger needed.`,
      advisory: populated,
      existing_pool_confirmation: existingPoolDoc?.demand_pool_confirmation || null,
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/v1/weather/advisories/:advisoryId/decision
exports.recordDecision = async (req, res, next) => {
  let createdPool = null;
  try {
    const { advisoryId } = req.params;
    const { decision, note = '', listingId, targetPriceBdt, minimumQuantityKg, deadline } = req.body;

    if (!['HOLD', 'CREATE_DEMAND_POOL'].includes(decision)) {
      return res.status(400).json({ message: 'decision must be HOLD or CREATE_DEMAND_POOL.' });
    }

    const advisory = await WeatherAdvisory.findOne({ advisory_id: advisoryId })
      .populate('crop', 'crop_id name')
      .populate('farmer', 'user_id name')
      .populate('hub', 'hub_id name district');

    if (!advisory) {
      return res.status(404).json({ message: `Advisory "${advisoryId}" not found.` });
    }

    // Match buyerDemandPoolRoutes: only the owning FARMER can record a decision or create a pool.
    if (
      req.user.role !== 'FARMER' ||
      !advisory.farmer ||
      String(advisory.farmer._id || advisory.farmer) !== String(req.user._id)
    ) {
      return res.status(403).json({
        code: 'FORBIDDEN_ADVISORY_OWNER',
        message: 'Only the farmer who owns this advisory can record a decision or create a demand pool.',
      });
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

    // Gate pool creation on forecast severity.
    if (!isAdvisoryPoolEligible(advisory)) {
      return res.status(400).json({
        code: 'POOL_NOT_REQUIRED',
        message: `Demand pool creation is not allowed for ${advisory.recommendation} forecasts below risk threshold ${Number(advisory.risk_threshold).toFixed(2)}.`,
      });
    }

    if (advisory.demand_pool_created) {
      return res.status(409).json({
        code: 'DUPLICATE_DEMAND_POOL',
        message: `Demand pool is already created for advisory ${advisory.advisory_id} (${advisory.demand_pool_confirmation?.reference_id}).`,
        confirmation: advisory.demand_pool_confirmation,
      });
    }

    // Per-farmer duplicate prevention on (farmer, crop, delivery_window)
    const existingForFarmerCropWindow = await WeatherAdvisory.findOne({
      farmer: advisory.farmer._id,
      crop: advisory.crop._id,
      delivery_window: advisory.delivery_window,
      demand_pool_created: true,
    }).lean();

    if (existingForFarmerCropWindow) {
      return res.status(409).json({
        code: 'DUPLICATE_CROP_WINDOW_POOL',
        message: `You already created a demand pool for ${advisory.crop.name} in ${advisory.delivery_window} (ref ${existingForFarmerCropWindow.demand_pool_confirmation?.reference_id}).`,
        confirmation: existingForFarmerCropWindow.demand_pool_confirmation,
      });
    }

    // Validate real listing and demand-pool fields.
    if (!listingId || !mongoose.Types.ObjectId.isValid(listingId)) {
      return res.status(400).json({ message: 'Please select a valid crop listing to create a real demand pool.' });
    }

    const listing = await CropListing.findById(listingId)
      .populate('crop', 'crop_id name')
      .populate('hub', 'hub_id name district')
      .lean();

    if (!listing) {
      return res.status(404).json({ message: 'Selected crop listing was not found.' });
    }
    if (String(listing.farmer) !== String(advisory.farmer._id)) {
      return res.status(403).json({ message: 'You can only create a demand pool from your own crop listing.' });
    }
    if (String(listing.crop?._id || listing.crop) !== String(advisory.crop._id)) {
      return res.status(400).json({ message: `Selected listing must be for ${advisory.crop.name}.` });
    }
    if (Number(listing.available_kg) <= 0 || listing.status === 'SOLD_OUT') {
      return res.status(400).json({ message: 'Selected crop listing has no available stock.' });
    }

    const activePoolForListing = await BuyerDemandPool.findOne({
      listing: listing._id,
      status: { $in: ['OPEN', 'READY_TO_LOCK'] },
    }).lean();

    if (activePoolForListing) {
      return res.status(409).json({
        code: 'LISTING_ALREADY_IN_POOL',
        message: `This listing is already in active demand pool ${activePoolForListing.pool_id}.`,
      });
    }

    const parsedTargetPrice = Number(targetPriceBdt ?? listing.asking_price_bdt);
    if (!Number.isFinite(parsedTargetPrice) || parsedTargetPrice < 0.01) {
      return res.status(400).json({ message: 'Target price must be at least 0.01 BDT/kg.' });
    }

    const parsedMinQty = Number(minimumQuantityKg ?? Math.min(500, listing.available_kg));
    if (!Number.isFinite(parsedMinQty) || parsedMinQty < 0.01) {
      return res.status(400).json({ message: 'Minimum combined quantity must be at least 0.01 kg.' });
    }

    const parsedDeadline = new Date(deadline);
    if (Number.isNaN(parsedDeadline.getTime()) || parsedDeadline.getTime() <= Date.now()) {
      return res.status(400).json({ message: 'Reservation deadline must be a valid future date/time.' });
    }

    // Matches controllers/buyerDemandPoolController.js pool_id format.
    const pool_id = `POOL-${new mongoose.Types.ObjectId().toString()}`;

    createdPool = await BuyerDemandPool.create({
      pool_id,
      listing: listing._id,
      minimum_quantity_kg: parsedMinQty,
      minimum_buyers: REQUIRED_MINIMUM_BUYERS,
      target_price_bdt: parsedTargetPrice,
      farmer_confirmed: true,
      deadline: parsedDeadline,
      status: 'OPEN',
      source: 'WEATHER_ADVISORY',
      weather_advisory: advisory._id,
      advisory_id: advisory.advisory_id,
      delivery_window: advisory.delivery_window,
    });

    const confirmation = {
      status: 'DEMAND_POOL_CREATED',
      message: `Demand pool ${pool_id} is created and open for buyers.`,
      reference_id: pool_id,
      demand_pool_id: String(createdPool._id),
      pool_id,
      listing_id: listing.listing_id,
      target_price_bdt: parsedTargetPrice,
      minimum_quantity_kg: parsedMinQty,
      minimum_buyers: REQUIRED_MINIMUM_BUYERS,
      deadline: parsedDeadline,
      advisory_id: advisory.advisory_id,
      crop_id: advisory.crop.crop_id,
      crop_name: advisory.crop.name,
      farmer_id: advisory.farmer.user_id,
      farmer_name: advisory.farmer.name || '',
      hub_id: listing.hub?.hub_id || advisory.hub?.hub_id || '',
      hub_name: listing.hub?.name || advisory.hub?.name || '',
      delivery_window: advisory.delivery_window,
      region_name: advisory.region_name,
      risk_score: advisory.risk_score,
      recommendation: advisory.recommendation,
      created_at: new Date(),
    };

    advisory.farmer_decision = 'CREATE_DEMAND_POOL';
    advisory.decision_at = new Date();
    advisory.decision_note = String(note || 'Farmer created demand pool from weather advisory popup.').trim();
    advisory.demand_pool_created = true;
    advisory.demand_pool = createdPool._id;
    advisory.demand_pool_confirmation = confirmation;
    await advisory.save();

    req.app.get('io')?.emit('weather:demand_pool_confirmed', confirmation);

    return res.status(201).json({
      status: 'ok',
      message: `Demand pool ${pool_id} is created for ${advisory.crop.name} • ${advisory.delivery_window} and is now live on Demand Pools.`,
      pool: createdPool,
      confirmation,
      advisory,
    });
  } catch (err) {
    if (createdPool?._id) {
      await BuyerDemandPool.deleteOne({ _id: createdPool._id }).catch(() => {});
    }
    if (err.code === 11000) {
      return res.status(409).json({
        code: 'DUPLICATE_CROP_WINDOW_POOL',
        message: 'You already created a weather-triggered demand pool for this crop and delivery window.',
      });
    }
    next(err);
  }
};

// GET /api/v1/weather/demand-pool-confirmation
// Combines weather-triggered demand pools with completed marketplace price-locked pools.
exports.getDemandPoolConfirmations = async (req, res, next) => {
  try {
    const isFarmer = req.user.role === 'FARMER';
    const feed = await loadDemandPoolConfirmationFeed({
      farmerId: isFarmer ? req.user._id : null,
    });

    return res.status(200).json({
      status: 'ok',
      count: feed.confirmations.length,
      marketplace_price_locked_count: feed.marketplaceConfirmations.length,
      weather_advisory_confirmation_count: feed.weatherConfirmations.length,
      confirmations: feed.confirmations,
    });
  } catch (err) {
    next(err);
  }
};