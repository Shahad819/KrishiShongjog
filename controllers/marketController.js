const Counter = require('../models/Counter');
const Crop = require('../models/Crop');
const Hub = require('../models/Hub');
const User = require('../models/User');
const MarketBenchmark = require('../models/MarketBenchmark');
const CropListing = require('../models/CropListing');
const MarketCollarConfig = require('../models/MarketCollarConfig');
const { routeAndValidateFarmerOffer } = require('../services/doubleAuctionEngine');

// Helper: build a lookup map of latest benchmark per (cropId + grade)
async function getBenchmarkMap() {
  const benchmarks = await MarketBenchmark.find({})
    .populate('crop', 'crop_id name bangla_name category unit')
    .sort({ recorded_date: -1, createdAt: -1 })
    .lean();

  const map = new Map();
  for (const b of benchmarks) {
    if (!b.crop) continue;
    const key = `${b.crop._id.toString()}_${b.grade}`;
    if (!map.has(key)) {
      map.set(key, b);
    }
  }
  return { map, list: Array.from(map.values()) };
}

// Helper: enrich a listing with verified benchmark comparison
function enrichWithBenchmark(listing, benchmarkMap) {
  const cropId = listing.crop?._id?.toString();
  const benchmark = cropId ? benchmarkMap.get(`${cropId}_${listing.grade}`) : null;

  let comparison = {
    benchmark_price_bdt: null,
    source: null,
    diff_bdt: null,
    diff_pct: null,
    fairness_tag: 'NO_BENCHMARK',
  };

  if (benchmark) {
    const diffBdt = Number((listing.asking_price_bdt - benchmark.benchmark_price_bdt).toFixed(2));
    const diffPct = Number(((diffBdt / benchmark.benchmark_price_bdt) * 100).toFixed(1));

    let fairnessTag = 'FAIR';
    if (diffPct <= -3) fairnessTag = 'BELOW_BENCHMARK';
    else if (diffPct >= 5) fairnessTag = 'ABOVE_BENCHMARK';

    comparison = {
      benchmark_price_bdt: benchmark.benchmark_price_bdt,
      source: benchmark.source,
      recorded_date: benchmark.recorded_date,
      diff_bdt: diffBdt,
      diff_pct: diffPct,
      fairness_tag: fairnessTag,
    };
  }

  return {
    ...listing,
    benchmark: comparison,
  };
}

// GET /api/v1/market/listings (Retail Storefront Pool Only: RETAIL & SPLIT with retail_qty_kg > 0)
exports.getListings = async (req, res, next) => {
  try {
    const { search = '', category = '', grade = '', district = '', sort = 'newest' } = req.query;

    const filter = {
      status: { $ne: 'SOLD_OUT' },
      market_channel: { $in: ['RETAIL', 'SPLIT'] },
      retail_qty_kg: { $gt: 0 },
    };
    if (grade) filter.grade = grade;

    let listings = await CropListing.find(filter)
      .populate('farmer', 'user_id name phone district')
      .populate('crop', 'crop_id name bangla_name category unit')
      .populate('hub', 'hub_id name district address')
      .lean();

    // Filter by populated fields
    if (category) {
      listings = listings.filter((l) => l.crop?.category === category);
    }
    if (district) {
      listings = listings.filter(
        (l) =>
          l.hub?.district?.toLowerCase() === district.toLowerCase() ||
          l.farmer?.district?.toLowerCase() === district.toLowerCase()
      );
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const exactListing = listings.find((l) => l.listing_id?.toLowerCase() === q);
      listings = exactListing
        ? [exactListing]
        : listings.filter(
            (l) =>
              l.crop?.name?.toLowerCase().includes(q) ||
              l.crop?.bangla_name?.toLowerCase().includes(q) ||
              l.farmer?.name?.toLowerCase().includes(q) ||
              l.hub?.name?.toLowerCase().includes(q) ||
              l.listing_id?.toLowerCase().includes(q)
          );
    }

    const { map: benchmarkMap } = await getBenchmarkMap();
    let enriched = listings.map((l) => enrichWithBenchmark(l, benchmarkMap));

    // Sorting
    if (sort === 'price_asc') {
      enriched.sort((a, b) => a.asking_price_bdt - b.asking_price_bdt);
    } else if (sort === 'price_desc') {
      enriched.sort((a, b) => b.asking_price_bdt - a.asking_price_bdt);
    } else if (sort === 'best_deal') {
      enriched.sort((a, b) => (a.benchmark.diff_pct ?? 999) - (b.benchmark.diff_pct ?? 999));
    } else {
      enriched.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }

    res.json({
      status: 'ok',
      count: enriched.length,
      data: enriched,
    });
  } catch (err) {
    next(err);
  }
};

// GET /api/v1/market/benchmarks
exports.getBenchmarks = async (req, res, next) => {
  try {
    const { list } = await getBenchmarkMap();
    res.json({
      status: 'ok',
      count: list.length,
      data: list,
    });
  } catch (err) {
    next(err);
  }
};

// GET /api/v1/market/meta
exports.getMarketMeta = async (req, res, next) => {
  try {
    const [crops, hubs, farmers] = await Promise.all([
      Crop.find({}).sort({ name: 1 }).lean(),
      Hub.find({ is_active: true }).sort({ district: 1, name: 1 }).lean(),
      User.find({ role: 'FARMER' }).sort({ name: 1 }).lean(),
    ]);

    const districts = [...new Set(hubs.map((h) => h.district))];

    res.json({
      status: 'ok',
      data: { crops, hubs, farmers, districts },
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/v1/market/listings (Auto-routes via Module 2 collar & threshold engine)
exports.createListing = async (req, res, next) => {
  try {
    const {
      farmerId,
      cropId,
      hubId,
      grade,
      quantity_kg,
      asking_price_bdt,
      harvest_date,
      delivery_window = 'WINDOW-2026-W1',
    } = req.body;

    if (!farmerId || !cropId || !hubId || !grade || !quantity_kg || !asking_price_bdt) {
      return res.status(400).json({
        status: 'error',
        message: 'farmerId, cropId, hubId, grade, quantity_kg, and asking_price_bdt are required.',
      });
    }

    const qty = Number(quantity_kg);
    const price = Number(asking_price_bdt);
    if (qty <= 0 || price <= 0) {
      return res.status(400).json({
        status: 'error',
        message: 'Quantity and asking price must be positive numbers.',
      });
    }

    // Look up active collar config (grade-specific first, then ALL)
    const cfg =
      (await MarketCollarConfig.findOne({ crop: cropId, grade, is_active: true }).lean()) ||
      (await MarketCollarConfig.findOne({ crop: cropId, grade: 'ALL', is_active: true }).lean());

    const routing = cfg
      ? routeAndValidateFarmerOffer({ quantity_kg: qty, asking_price_bdt: price }, cfg)
      : {
          valid: true,
          market_channel: 'RETAIL',
          wholesale_qty_kg: 0,
          retail_qty_kg: qty,
          auction_status: 'RETAIL_POOL',
          reason_code: 'ROUTED_RETAIL_NO_CONFIG',
          explanation: `Routed ${qty} kg to RETAIL storefront (no collar config set for this crop yet).`,
        };

    const listing_id = await Counter.getNextId('listingId', 'LIST');

    const created = await CropListing.create({
      listing_id,
      farmer: farmerId,
      crop: cropId,
      hub: hubId,
      grade,
      quantity_kg: qty,
      available_kg: qty,
      asking_price_bdt: price,
      harvest_date: harvest_date ? new Date(harvest_date) : new Date(),
      status: routing.valid ? 'AVAILABLE' : 'RESERVED',
      delivery_window,
      market_channel: routing.market_channel,
      wholesale_qty_kg: routing.wholesale_qty_kg,
      retail_qty_kg: routing.retail_qty_kg,
      auction_status: routing.auction_status,
      reason_code: routing.reason_code,
      reason_explanation: routing.explanation,
    });

    const populated = await CropListing.findById(created._id)
      .populate('farmer', 'user_id name phone district')
      .populate('crop', 'crop_id name bangla_name category unit')
      .populate('hub', 'hub_id name district address')
      .lean();

    const { map: benchmarkMap } = await getBenchmarkMap();
    const enriched = enrichWithBenchmark(populated, benchmarkMap);

    const io = req.app.get('io');
    if (io) {
      io.emit('market:listing_created', enriched);
      io.emit('auction:updated', { type: 'LISTING_ROUTED', listing_id });
    }

    res.status(201).json({
      status: 'ok',
      message: routing.explanation,
      routing,
      data: enriched,
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/v1/market/benchmarks
exports.upsertBenchmark = async (req, res, next) => {
  try {
    const { cropId, grade, benchmark_price_bdt, source } = req.body;

    if (!cropId || !grade || !benchmark_price_bdt || Number(benchmark_price_bdt) <= 0) {
      return res.status(400).json({
        status: 'error',
        message: 'cropId, grade, and a positive benchmark_price_bdt are required.',
      });
    }

    const benchmark_id = await Counter.getNextId('benchmarkId', 'BMK');
    const created = await MarketBenchmark.create({
      benchmark_id,
      crop: cropId,
      grade,
      benchmark_price_bdt: Number(benchmark_price_bdt),
      source: source || 'DAM Daily Market Report',
      recorded_date: new Date(),
    });

    const populated = await MarketBenchmark.findById(created._id)
      .populate('crop', 'crop_id name bangla_name category unit')
      .lean();

    res.status(201).json({
      status: 'ok',
      data: populated,
    });
  } catch (err) {
    next(err);
  }
};