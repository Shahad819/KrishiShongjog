const mongoose = require('mongoose');
require('dotenv').config();

const connectDB = require('./config/db');
const User = require('./models/User');
const Hub = require('./models/Hub');
const Crop = require('./models/Crop');
const MarketBenchmark = require('./models/MarketBenchmark');
const CropListing = require('./models/CropListing');
const MarketCollarConfig = require('./models/MarketCollarConfig');
const BuyerOrder = require('./models/BuyerOrder');

const {
  computeCollarBounds,
  routeAndValidateFarmerOffer,
  validateBuyerOrder,
} = require('./services/doubleAuctionEngine');

async function seedModule2() {
  await connectDB();

  const [crops, hubs, users, benchmarks] = await Promise.all([
    Crop.find().lean(),
    Hub.find().lean(),
    User.find().lean(),
    MarketBenchmark.find().lean(),
  ]);

  if (!crops.length || !hubs.length || !users.length) {
    throw new Error('Base data missing. Run "node seed.js" first before running "node seedModule2.js".');
  }

  const cropByCode = new Map(crops.map((c) => [c.crop_id, c]));
  const hubByCode = new Map(hubs.map((h) => [h.hub_id, h]));
  const userByCode = new Map(users.map((u) => [u.user_id, u]));

  const getPRef = (cropDoc, fallback) => {
    const bmk = benchmarks.find((b) => String(b.crop) === String(cropDoc._id) && b.grade === 'A');
    return bmk ? bmk.benchmark_price_bdt : fallback;
  };

  // 1. Seed Per-Crop Market & Collar Configurations
  const configSpecs = [
    {
      config_id: 'DEMO-CFG00001',
      crop: cropByCode.get('DEMO-CROP00001') || crops[0], // Miniket Rice (P_ref = 72)
      grade: 'ALL',
      wholesale_threshold_kg: 500,
      retail_max_cap_kg: 200,
      allow_split_routing: true,
      retail_split_ratio_pct: 15,
      p_ref_bdt: getPRef(cropByCode.get('DEMO-CROP00001') || crops[0], 72),
      alpha_pct: 10, // F_max = 79.20
      beta_pct: 10,  // B_min = 64.80
      clearing_rule: 'MIDPOINT',
    },
    {
      config_id: 'DEMO-CFG00002',
      crop: cropByCode.get('DEMO-CROP00002') || crops[1], // Diamond Potato (P_ref = 38)
      grade: 'ALL',
      wholesale_threshold_kg: 1000,
      retail_max_cap_kg: 250,
      allow_split_routing: false,
      retail_split_ratio_pct: 0,
      p_ref_bdt: getPRef(cropByCode.get('DEMO-CROP00002') || crops[1], 38),
      alpha_pct: 12, // F_max = 42.56
      beta_pct: 10,  // B_min = 34.20
      clearing_rule: 'MIDPOINT',
    },
    {
      config_id: 'DEMO-CFG00003',
      crop: cropByCode.get('DEMO-CROP00003') || crops[2], // Deshi Onion (P_ref = 85)
      grade: 'ALL',
      wholesale_threshold_kg: 400,
      retail_max_cap_kg: 150,
      allow_split_routing: false,
      retail_split_ratio_pct: 0,
      p_ref_bdt: getPRef(cropByCode.get('DEMO-CROP00003') || crops[2], 85),
      alpha_pct: 10, // F_max = 93.50
      beta_pct: 10,  // B_min = 76.50
      clearing_rule: 'MIDPOINT',
    },
    {
      config_id: 'DEMO-CFG00004',
      crop: cropByCode.get('DEMO-CROP00004') || crops[3], // Red Tomato (P_ref = 55)
      grade: 'ALL',
      wholesale_threshold_kg: 300,
      retail_max_cap_kg: 100,
      allow_split_routing: false,
      retail_split_ratio_pct: 0,
      p_ref_bdt: getPRef(cropByCode.get('DEMO-CROP00004') || crops[3], 55),
      alpha_pct: 10, // F_max = 60.50
      beta_pct: 10,  // B_min = 49.50
      clearing_rule: 'MIDPOINT',
    },
  ];

  const configByCropId = new Map();
  for (const spec of configSpecs) {
    const bounds = computeCollarBounds({
      p_ref_bdt: spec.p_ref_bdt,
      alpha_pct: spec.alpha_pct,
      beta_pct: spec.beta_pct,
    });
    const doc = await MarketCollarConfig.findOneAndUpdate(
      { crop: spec.crop._id, grade: spec.grade, batch_label: 'DEFAULT' },
      {
        $set: {
          config_id: spec.config_id,
          wholesale_threshold_kg: spec.wholesale_threshold_kg,
          retail_max_cap_kg: spec.retail_max_cap_kg,
          allow_split_routing: spec.allow_split_routing,
          retail_split_ratio_pct: spec.retail_split_ratio_pct,
          ...bounds,
          clearing_rule: spec.clearing_rule,
          enforce_hub_capacity: true,
          is_active: true,
        },
      },
      { upsert: true, returnDocument: 'after' }
    );
    configByCropId.set(String(spec.crop._id), doc);
  }

  // 2. Add two Module 2 demo listings (one small retail lot, one collar-breaching offer)
  const rice = cropByCode.get('DEMO-CROP00001') || crops[0];
  const potato = cropByCode.get('DEMO-CROP00002') || crops[1];
  const tomato = cropByCode.get('DEMO-CROP00004') || crops[3];

  const karwanHub = hubByCode.get('DEMO-HUB00001') || hubs[0];
  const boguraHub = hubByCode.get('DEMO-HUB00003') || hubs[2];

  const farmer1 = userByCode.get('DEMO-USER00001') || users[0];
  const farmer2 = userByCode.get('DEMO-USER00002') || users[1];
  const buyer1 = userByCode.get('DEMO-USER00004') || users.find((u) => u.role === 'BUYER') || users[0];
  const buyer2 = userByCode.get('DEMO-USER00005') || buyer1;

  const extraListings = [
    {
      listing_id: 'DEMO-LIST00006',
      farmer: farmer2._id,
      crop: rice._id,
      hub: karwanHub._id,
      grade: 'A',
      quantity_kg: 700,
      available_kg: 700,
      asking_price_bdt: 73.0,
      harvest_date: new Date(),
      delivery_window: 'WINDOW-2026-W1',
    },
    {
      listing_id: 'DEMO-LIST00007',
      farmer: farmer1._id,
      crop: tomato._id,
      hub: karwanHub._id,
      grade: 'A',
      quantity_kg: 120, // Below 300 kg threshold -> auto-routed to RETAIL
      available_kg: 120,
      asking_price_bdt: 54.0,
      harvest_date: new Date(),
      delivery_window: 'WINDOW-2026-W1',
    },
    {
      listing_id: 'DEMO-LIST00008',
      farmer: farmer2._id,
      crop: rice._id,
      hub: karwanHub._id,
      grade: 'A',
      quantity_kg: 600,
      available_kg: 600,
      asking_price_bdt: 84.0, // Above F_max (79.20) -> REJECTED_COLLAR
      harvest_date: new Date(),
      delivery_window: 'WINDOW-2026-W1',
    },
  ];

  for (const item of extraListings) {
    const exists = await CropListing.findOne({ listing_id: item.listing_id });
    if (!exists) {
      await CropListing.create(item);
    }
  }

  // Run Module 2 auto-routing & collar validation across all open listings
  const allListings = await CropListing.find({ status: { $in: ['AVAILABLE', 'RESERVED'] } });
  for (const listing of allListings) {
    const cfg = configByCropId.get(String(listing.crop));
    const routing = routeAndValidateFarmerOffer(
      { quantity_kg: listing.available_kg, asking_price_bdt: listing.asking_price_bdt },
      cfg
    );
    listing.delivery_window = listing.delivery_window || 'WINDOW-2026-W1';
    listing.market_channel = routing.market_channel;
    listing.wholesale_qty_kg = routing.wholesale_qty_kg;
    listing.retail_qty_kg = routing.retail_qty_kg;
    listing.auction_status = routing.auction_status;
    listing.reason_code = routing.reason_code;
    listing.reason_explanation = routing.explanation;
    await listing.save();
  }

  // 3. Seed Sample Buyer Orders (Valid Wholesale Bids, Retail Order, Collar Rejection, MOQ Rejection)
  const sampleOrders = [
    {
      order_id: 'DEMO-ORD00001',
      buyer: buyer1._id,
      crop: rice._id,
      hub: karwanHub._id,
      grade: 'A',
      delivery_window: 'WINDOW-2026-W1',
      order_type: 'WHOLESALE',
      quantity_kg: 1300,
      bid_price_bdt: 76.0,
    },
    {
      order_id: 'DEMO-ORD00002',
      buyer: buyer2._id,
      crop: rice._id,
      hub: karwanHub._id,
      grade: 'A',
      delivery_window: 'WINDOW-2026-W1',
      order_type: 'WHOLESALE',
      quantity_kg: 600,
      bid_price_bdt: 71.5, // Will partially clear or stay unmatched if price spread doesn't overlap
    },
    {
      order_id: 'DEMO-ORD00003',
      buyer: buyer1._id,
      crop: potato._id,
      hub: boguraHub._id,
      grade: 'A',
      delivery_window: 'WINDOW-2026-W1',
      order_type: 'WHOLESALE',
      quantity_kg: 1500,
      bid_price_bdt: 40.0,
    },
    {
      order_id: 'DEMO-ORD00004',
      buyer: buyer2._id,
      crop: tomato._id,
      hub: karwanHub._id,
      grade: 'A',
      delivery_window: 'WINDOW-2026-W1',
      order_type: 'RETAIL',
      quantity_kg: 60,
      bid_price_bdt: 56.0,
    },
    {
      order_id: 'DEMO-ORD00005',
      buyer: buyer2._id,
      crop: rice._id,
      hub: karwanHub._id,
      grade: 'A',
      delivery_window: 'WINDOW-2026-W1',
      order_type: 'WHOLESALE',
      quantity_kg: 250, // Below 500 kg MOQ -> REJECTED_LOT
      bid_price_bdt: 74.0,
    },
    {
      order_id: 'DEMO-ORD00006',
      buyer: buyer1._id,
      crop: rice._id,
      hub: karwanHub._id,
      grade: 'A',
      delivery_window: 'WINDOW-2026-W1',
      order_type: 'WHOLESALE',
      quantity_kg: 700,
      bid_price_bdt: 59.0, // Below B_min (64.80) -> REJECTED_COLLAR
    },
  ];

  for (const spec of sampleOrders) {
    const exists = await BuyerOrder.findOne({ order_id: spec.order_id });
    if (exists) continue;

    const cfg = configByCropId.get(String(spec.crop));
    const validation = validateBuyerOrder(spec, cfg);

    await BuyerOrder.create({
      ...spec,
      filled_kg: 0,
      remaining_kg: validation.valid ? spec.quantity_kg : 0,
      status: validation.status,
      reason_code: validation.reason_code,
      reason_explanation: validation.explanation,
    });
  }

  console.log('Module 2 collar configs, routed listings, and buyer orders seeded successfully.');
}

seedModule2()
  .catch((err) => {
    console.error('Module 2 seed failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());