const { makeReceipt } = require('../services/deliveries');
const { visibleListings } = require('../services/marketVisibility');
const demoManager = require('../services/demoManager');
const Counter = require('../models/Counter');
const Crop = require('../models/Crop');
const Hub = require('../models/Hub');
const User = require('../models/User');
const MarketBenchmark = require('../models/MarketBenchmark');
const CropListing = require('../models/CropListing');

// Helper: build a lookup map of latest benchmark per (cropId + grade)
async function getBenchmarkMap() {
  const benchmarks = await MarketBenchmark.find({ publishedBy: { $type: 'objectId' } })
    .populate('crop', 'crop_id name bangla_name category unit')
    .sort({ recorded_date: -1, createdAt: -1, _id: -1 })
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

// GET /api/v1/market/listings
exports.getListings = async (req, res, next) => {
  try {
    const { search = '', category = '', grade = '', district = '', sort = 'newest' } = req.query;

    const filter = { status:'AVAILABLE', market_channel:{$ne:'REJECTED'} };
    if (grade) filter.grade = grade;
    // A pasted full ID must never resolve to a similarly named demo listing.
    const exactId = /^(?:DEMO-)?LIST[0-9]{5,}$/i.test(search.trim());
    if (exactId) filter.listing_id = search.trim().toUpperCase();

    let listings = await CropListing.find(filter).select('+initialBatch')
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
    if (!exactId && search.trim()) {
      const q = search.trim().toLowerCase();
      const exactListing = listings.find(l => l.listing_id?.toLowerCase() === q);
      listings = exactListing ? [exactListing] : listings.filter(
        (l) =>
          l.crop?.name?.toLowerCase().includes(q) ||
          l.crop?.bangla_name?.toLowerCase().includes(q) ||
          l.farmer?.name?.toLowerCase().includes(q) ||
          l.hub?.name?.toLowerCase().includes(q) ||
          l.listing_id?.toLowerCase().includes(q)
      );
    }

    listings = await visibleListings(listings);
    const { map: benchmarkMap, list: benchmarks } = await getBenchmarkMap();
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
      benchmarks,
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
    const [crops, hubs, farmers, manager] = await Promise.all([
      Crop.find({}).sort({ name: 1 }).lean(),
      Hub.find({ is_active: true }).sort({ district: 1, name: 1 }).lean(),
      User.find({ role: 'FARMER' }).sort({ name: 1 }).lean(),
      demoManager(req),
    ]);

    const districts = [...new Set(hubs.map((h) => h.district))];

    res.json({
      status: 'ok',
      data: { crops, hubs, farmers, districts, benchmarkManager: manager?.name || null },
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/v1/market/listings
exports.createListing = async (req, res, next) => {
  try {
    const { cropId, hubId, grade, quantity_kg, asking_price_bdt, harvest_date } = req.body;
    const farmerId = req.user?._id;

    if (!farmerId || req.user?.role !== 'FARMER') {
      return res.status(403).json({ status: 'error', message: 'Only logged-in farmers can create crop listings.' });
    }

    if (!cropId || !hubId || !grade || !quantity_kg || !asking_price_bdt) {
      return res.status(400).json({
        status: 'error',
        message: 'cropId, hubId, grade, quantity_kg, and asking_price_bdt are required.',
      });
    }

    const qty = Number(quantity_kg);
    const price = Number(asking_price_bdt);
    if (!Number.isFinite(qty) || !Number.isFinite(price) || qty <= 0 || price <= 0) {
      return res.status(400).json({
        status: 'error',
        message: 'Quantity and asking price must be positive numbers.',
      });
    }

    if (![String(farmerId), cropId, hubId].every(id => typeof id === 'string' && /^[a-f0-9]{24}$/i.test(id))) {
      return res.status(400).json({ message: 'Choose a farmer, crop and hub from the list.' });
    }
    const [farmer, crop, hub] = await Promise.all([
      User.findOne({ _id: farmerId, role: 'FARMER' }).select('user_id name phone district').lean(),
      Crop.findById(cropId).select('crop_id name bangla_name category unit').lean(),
      Hub.findOne({ _id: hubId, is_active: true }).select('hub_id name district address').lean(),
    ]);
    if (!farmer || !crop || !hub) {
      return res.status(400).json({ message: 'Select an existing farmer, crop and active hub.' });
    }
    const { map: benchmarkMap } = await getBenchmarkMap();
    const listing_id = await Counter.getNextId('listingId', 'LIST');
    const listing = new CropListing({ listing_id, farmer: farmerId, crop: cropId, hub: hubId,
      grade, quantity_kg: qty, available_kg: qty, asking_price_bdt: price,
      harvest_date: harvest_date ? new Date(harvest_date) : new Date(), status: 'AVAILABLE' });
    const Collar=require('../models/MarketCollarConfig');
    const cfg=await Collar.findOne({crop:cropId,grade,is_active:true}) || await Collar.findOne({crop:cropId,grade:'ALL',is_active:true});
    if(cfg){
      const route=require('../services/doubleAuctionEngine').routeAndValidateFarmerOffer(listing,cfg);
      if(!route.valid) listing.status='RESERVED';
      Object.assign(listing,{market_channel:route.market_channel,wholesale_qty_kg:route.wholesale_qty_kg,
        retail_qty_kg:route.retail_qty_kg,auction_status:route.auction_status,reason_code:route.reason_code,
        reason_explanation:route.explanation});
    }else{
      Object.assign(listing,{market_channel:'RETAIL',retail_qty_kg:qty,auction_status:'RETAIL_POOL',
        reason_code:'ROUTED_RETAIL_NO_CONFIG',reason_explanation:'No wholesale rule for this crop yet.'});
    }
    const batchId = listing_id + '.1';
    listing.initialBatch = makeReceipt(batchId, { _id: listing._id, listing_id, grade, farmer, crop, hub }, qty);
    await listing.save();
    const populated = listing.toObject();
    delete populated.initialBatch;
    const enriched = enrichWithBenchmark({ ...populated, farmer, crop, hub, batchId, hubReview: 'Pending' }, benchmarkMap);

    // Notify connected clients in real time
    const io = req.app.get('io');
    if (io) io.emit('market:listing_created', enriched);

    res.status(201).json({
      status: 'ok',
      data: enriched,
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/v1/market/benchmarks
exports.publishBenchmark = async (req, res, next) => {
  try {
    const manager = await demoManager(req);
    if (!manager) return res.status(403).json({ message: 'Publish on the host laptop as the local hub manager.' });
    const { cropId, grade, benchmark_price_bdt: price, source = '' } = req.body || {};
    if (typeof cropId !== 'string' || !/^[a-f0-9]{24}$/i.test(cropId) ||
        !['A', 'B', 'C'].includes(grade) || !await Crop.exists({ _id: cropId })) {
      return res.status(400).json({ message: 'Choose an existing crop and grade A, B or C.' });
    }
    if (!['number', 'string'].includes(typeof price) || !/^\d+(\.\d{1,2})?$/.test(String(price)) ||
        Number(price) <= 0 || !Number.isSafeInteger(Math.round(Number(price) * 100))) {
      return res.status(400).json({ message: 'Enter a positive BDT/kg price with up to two decimal places.' });
    }
    if (typeof source !== 'string' || source.length > 160) {
      return res.status(400).json({ message: 'Use up to 160 characters for the price source.' });
    }
    const benchmark_id = await Counter.getNextId('hubBenchmarkId', 'HUB-BMK');
    const created = await MarketBenchmark.create({
      benchmark_id, crop: cropId, grade, benchmark_price_bdt: Number(price),
      publishedBy: manager._id, source: source.trim() || 'Hub manager · ' + manager.name,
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