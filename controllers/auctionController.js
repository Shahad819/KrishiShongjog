const Counter = require('../models/Counter');
const Crop = require('../models/Crop');
const Hub = require('../models/Hub');
const User = require('../models/User');
const MarketBenchmark = require('../models/MarketBenchmark');
const CropListing = require('../models/CropListing');
const MarketCollarConfig = require('../models/MarketCollarConfig');
const BuyerOrder = require('../models/BuyerOrder');
const AuctionBatchAudit = require('../models/AuctionBatchAudit');
const EscrowStub = require('../models/EscrowStub');

const {
  computeCollarBounds,
  routeAndValidateFarmerOffer,
  validateBuyerOrder,
  runDoubleAuctionBatch,
} = require('../services/doubleAuctionEngine');

function buildConfigsMap(configs) {
  const map = new Map();
  for (const cfg of configs) {
    if (!cfg.is_active) continue;
    const cropIdStr = String(cfg.crop?._id || cfg.crop);
    map.set(`${cropIdStr}_${cfg.grade}`, cfg);
  }
  return map;
}

function findConfigFor(configsMap, cropId, grade) {
  const cid = String(cropId);
  return configsMap.get(`${cid}_${grade}`) || configsMap.get(`${cid}_ALL`) || null;
}

/**
 * GET /api/v1/auctions/overview
 */
exports.getAuctionOverview = async (req, res, next) => {
  try {
    const [configs, listings, orders, audits, escrowStubs, crops, hubs, users] = await Promise.all([
      MarketCollarConfig.find().populate('crop').sort({ createdAt: 1 }).lean(),
      CropListing.find().select('+initialBatch')
        .populate('farmer', 'user_id name district')
        .populate('crop', 'crop_id name bangla_name category')
        .populate('hub', 'hub_id name district address available_capacity_kg total_capacity_kg')
        .sort({ createdAt: -1 })
        .lean(),
      BuyerOrder.find()
        .populate('buyer', 'user_id name district')
        .populate('crop', 'crop_id name bangla_name category')
        .populate('hub', 'hub_id name district address available_capacity_kg')
        .populate('preferred_origin_hub', 'hub_id name district')
        .sort({ createdAt: -1 })
        .lean(),
      AuctionBatchAudit.find().sort({ createdAt: -1 }).limit(10).lean(),
      EscrowStub.find().sort({ createdAt: -1 }).limit(20).lean(),
      Crop.find().sort({ crop_id: 1 }).lean(),
      Hub.find({ is_active: true }).sort({ hub_id: 1 }).lean(),
      User.find().select('user_id name role district').sort({ user_id: 1 }).lean(),
    ]);

    res.json({
      configs,
      listings:await require('../services/marketVisibility').visibleListings(listings),
      orders,
      audits,
      escrowStubs,
      references: {
        crops,
        hubs,
        farmers: users.filter((u) => u.role === 'FARMER'),
        buyers: users.filter((u) => u.role === 'BUYER'),
      },
    });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/v1/auctions/configs
 */
exports.upsertCollarConfig = async (req, res, next) => {
  try {
    const {
      crop_id,
      grade = 'ALL',
      batch_label = 'DEFAULT',
      wholesale_threshold_kg,
      retail_max_cap_kg = null,
      allow_split_routing = false,
      retail_split_ratio_pct = 0,
      p_ref_bdt,
      alpha_pct = 10,
      beta_pct = 10,
      f_max_bdt = null,
      b_min_bdt = null,
      clearing_rule = 'MIDPOINT',
      enforce_hub_capacity = true,
      re_evaluate_open_orders = true,
    } = req.body;

    if (!crop_id) {
      return res.status(400).json({ message: 'crop_id is required.' });
    }

    const crop = await Crop.findOne({
      $or: [{ crop_id }, ...(crop_id.match(/^[0-9a-fA-F]{24}$/) ? [{ _id: crop_id }] : [])],
    });
    if (!crop) {
      return res.status(404).json({ message: `Crop "${crop_id}" not found.` });
    }

    let effectivePRef = p_ref_bdt != null && p_ref_bdt !== '' ? Number(p_ref_bdt) : null;
    if (!effectivePRef) {
      const bmk = await MarketBenchmark.findOne({
        crop: crop._id,
        ...(grade !== 'ALL' ? { grade } : {}),
      }).sort({ recorded_date: -1 });
      if (!bmk) {
        return res.status(400).json({
          message: 'p_ref_bdt is required because no DAM MarketBenchmark exists for this crop.',
        });
      }
      effectivePRef = bmk.benchmark_price_bdt;
    }

    const bounds = computeCollarBounds({
      p_ref_bdt: effectivePRef,
      alpha_pct,
      beta_pct,
      f_max_bdt: f_max_bdt != null && f_max_bdt !== '' ? Number(f_max_bdt) : null,
      b_min_bdt: b_min_bdt != null && b_min_bdt !== '' ? Number(b_min_bdt) : null,
    });

    const threshold = Number(wholesale_threshold_kg);
    if (!Number.isFinite(threshold) || threshold < 1) {
      return res.status(400).json({ message: 'wholesale_threshold_kg must be >= 1 kg.' });
    }

    let config = await MarketCollarConfig.findOne({
      crop: crop._id,
      grade,
      batch_label,
    });

    if (!config) {
      const config_id = await Counter.getNextId('collar_config', 'CFG-');
      config = await MarketCollarConfig.create({
        config_id,
        crop: crop._id,
        grade,
        batch_label,
        wholesale_threshold_kg: threshold,
        retail_max_cap_kg:
          retail_max_cap_kg != null && retail_max_cap_kg !== '' ? Number(retail_max_cap_kg) : null,
        allow_split_routing: Boolean(allow_split_routing),
        retail_split_ratio_pct: Number(retail_split_ratio_pct || 0),
        ...bounds,
        clearing_rule,
        enforce_hub_capacity: Boolean(enforce_hub_capacity),
        is_active: true,
      });
    } else {
      config.wholesale_threshold_kg = threshold;
      config.retail_max_cap_kg =
        retail_max_cap_kg != null && retail_max_cap_kg !== '' ? Number(retail_max_cap_kg) : null;
      config.allow_split_routing = Boolean(allow_split_routing);
      config.retail_split_ratio_pct = Number(retail_split_ratio_pct || 0);
      config.p_ref_bdt = bounds.p_ref_bdt;
      config.alpha_pct = bounds.alpha_pct;
      config.beta_pct = bounds.beta_pct;
      config.f_max_bdt = bounds.f_max_bdt;
      config.b_min_bdt = bounds.b_min_bdt;
      config.clearing_rule = clearing_rule;
      config.enforce_hub_capacity = Boolean(enforce_hub_capacity);
      config.is_active = true;
      await config.save();
    }

    if (re_evaluate_open_orders) {
      const allConfigs = await MarketCollarConfig.find({ is_active: true }).lean();
      const configsMap = buildConfigsMap(allConfigs);
      const openListings = await CropListing.find({
        crop: crop._id,
        status: { $in: ['AVAILABLE', 'RESERVED'] },
        auction_status: { $in: ['PENDING', 'UNMATCHED', 'REJECTED_COLLAR', 'RETAIL_POOL'] },
      });

      for (const item of openListings) {
        const cfg = findConfigFor(configsMap, item.crop, item.grade);
        const routing = routeAndValidateFarmerOffer(
          { quantity_kg: item.available_kg, asking_price_bdt: item.asking_price_bdt },
          cfg
        );
        if(!cfg)continue;
        item.status=routing.valid?'AVAILABLE':'RESERVED';
        item.market_channel = routing.market_channel;
        item.wholesale_qty_kg = routing.wholesale_qty_kg;
        item.retail_qty_kg = routing.retail_qty_kg;
        item.auction_status = routing.auction_status;
        item.reason_code = routing.reason_code;
        item.reason_explanation = routing.explanation;
        await item.save();
      }
    }

    const populated = await MarketCollarConfig.findById(config._id).populate('crop').lean();
    req.app.get('io')?.emit('auction:updated', { type: 'CONFIG_UPDATED', config_id: config.config_id });

    res.status(201).json({
      message: 'Market collar configuration saved.',
      config: populated,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/v1/auctions/listings
 */
exports.submitRoutedFarmerListing = async (req, res, next) => {
  try {
    const {
      farmer_id,
      crop_id,
      hub_id,
      grade = 'A',
      quantity_kg,
      asking_price_bdt,
      delivery_window = 'WINDOW-2026-W1',
      harvest_date,
    } = req.body;

    const [farmer, crop, hub] = await Promise.all([
      User.findOne({ user_id: req.user.role==='ADMIN'?String(farmer_id):req.user.user_id }),
      Crop.findOne({ crop_id }),
      Hub.findOne({ hub_id }),
    ]);

    if (farmer?.role!=='FARMER') return res.status(404).json({ message: `Farmer "${farmer_id}" not found.` });
    if (!crop) return res.status(404).json({ message: `Crop "${crop_id}" not found.` });
    if (!hub) return res.status(404).json({ message: `Hub "${hub_id}" not found.` });

    const allConfigs = await MarketCollarConfig.find({ is_active: true }).lean();
    const configsMap = buildConfigsMap(allConfigs);
    const cfg = findConfigFor(configsMap, crop._id, grade);

    const routing = routeAndValidateFarmerOffer(
      { quantity_kg: Number(quantity_kg), asking_price_bdt: Number(asking_price_bdt) },
      cfg
    );

    const listing_id = await Counter.getNextId('listing', 'LIST-');
    const listing = new CropListing({
      listing_id,
      farmer: farmer._id,
      crop: crop._id,
      hub: hub._id, // Origin / Drop-off Hub
      grade,
      quantity_kg: Number(quantity_kg),
      available_kg: Number(quantity_kg),
      asking_price_bdt: Number(asking_price_bdt),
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

    listing.initialBatch = require('../services/deliveries').makeReceipt(listing_id+'.1',
      {_id:listing._id, listing_id, grade, farmer,crop,hub},listing.quantity_kg);
    await listing.save();
    const populated = await CropListing.findById(listing._id)
      .populate('farmer', 'user_id name district')
      .populate('crop', 'crop_id name bangla_name category')
      .populate('hub', 'hub_id name district address available_capacity_kg')
      .lean();

    req.app.get('io')?.emit('auction:updated', { type: 'LISTING_ROUTED', listing_id });

    res.status(201).json({
      message: routing.explanation,
      routing,
      listing: populated,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/v1/auctions/orders
 */
exports.submitBuyerOrder = async (req, res, next) => {
  try {
    const {
      buyer_id,
      crop_id,
      hub_id, // Destination / Receiving Hub
      preferred_origin_hub_id = 'ANY',
      grade = 'A',
      delivery_window = 'WINDOW-2026-W1',
      order_type = 'WHOLESALE',
      quantity_kg,
      bid_price_bdt,
    } = req.body;

    const [buyer, crop, destHub, originHub] = await Promise.all([
      User.findOne({ user_id: req.user.role==='ADMIN'?String(buyer_id):req.user.user_id }),
      Crop.findOne({ crop_id }),
      Hub.findOne({ hub_id }),
      preferred_origin_hub_id && preferred_origin_hub_id !== 'ANY'
        ? Hub.findOne({ hub_id: preferred_origin_hub_id })
        : Promise.resolve(null),
    ]);

    if (buyer?.role!=='BUYER') return res.status(404).json({ message: `Buyer "${buyer_id}" not found.` });
    if (!crop) return res.status(404).json({ message: `Crop "${crop_id}" not found.` });
    if (!destHub) return res.status(404).json({ message: `Destination Hub "${hub_id}" not found.` });
    if (preferred_origin_hub_id && preferred_origin_hub_id !== 'ANY' && !originHub) {
      return res.status(404).json({ message: `Preferred Origin Hub "${preferred_origin_hub_id}" not found.` });
    }

    const allConfigs = await MarketCollarConfig.find({ is_active: true }).lean();
    const configsMap = buildConfigsMap(allConfigs);
    const cfg = findConfigFor(configsMap, crop._id, grade);

    const validation = validateBuyerOrder(
      {
        order_type,
        quantity_kg: Number(quantity_kg),
        bid_price_bdt: Number(bid_price_bdt),
      },
      cfg
    );

    const order_id = await Counter.getNextId('buyer_order', 'ORD-');
    const qty = Number(quantity_kg);

    const order = await BuyerOrder.create({
      order_id,
      buyer: buyer._id,
      crop: crop._id,
      hub: destHub._id,
      preferred_origin_hub: originHub ? originHub._id : null,
      grade,
      delivery_window,
      order_type,
      quantity_kg: qty,
      filled_kg: 0,
      remaining_kg: validation.valid ? qty : 0,
      bid_price_bdt: Number(bid_price_bdt),
      status: validation.status,
      reason_code: validation.reason_code,
      reason_explanation: validation.explanation,
    });

    const populated = await BuyerOrder.findById(order._id)
      .populate('buyer', 'user_id name district')
      .populate('crop', 'crop_id name bangla_name category')
      .populate('hub', 'hub_id name district address available_capacity_kg')
      .populate('preferred_origin_hub', 'hub_id name district')
      .lean();

    req.app.get('io')?.emit('auction:updated', { type: 'ORDER_SUBMITTED', order_id });

    res.status(201).json({
      message: validation.explanation,
      validation,
      order: populated,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/v1/auctions/clear
 */
exports.runClearingBatch = async (req, res, next) => {
  try {
    const {
      delivery_window = 'WINDOW-2026-W1',
      clearing_rule = null,
      dry_run = false,
      triggered_by = 'ADMIN_OBSERVER',
    } = req.body || {};

    const allConfigs = await MarketCollarConfig.find({ is_active: true }).lean();
    const configsMap = buildConfigsMap(allConfigs);

    const windowFilter =
      delivery_window && delivery_window !== 'ALL' ? { delivery_window } : {};

    const [candidates, rawOrders] = await Promise.all([
      CropListing.find({
        ...windowFilter,
        status: { $in: ['AVAILABLE', 'RESERVED'] },
        available_kg: { $gt: 0 },
        auction_status: { $in: ['PENDING', 'PARTIAL_FILL', 'UNMATCHED', 'REJECTED_COLLAR', 'RETAIL_POOL'] },
      }).select('+initialBatch')
        .populate('farmer', 'user_id name')
        .populate('crop', 'crop_id name')
        .populate('hub', 'hub_id name address available_capacity_kg')
        .lean(),
      BuyerOrder.find({
        ...windowFilter,
        status: { $in: ['VALIDATED', 'PARTIAL_FILL', 'UNMATCHED'] },
        remaining_kg: { $gt: 0 },
      })
        .populate('buyer', 'user_id name')
        .populate('crop', 'crop_id name')
        .populate('hub', 'hub_id name address available_capacity_kg')
        .populate('preferred_origin_hub', 'hub_id name')
        .lean(),
    ]);

    const rawListings = (await require('../services/marketVisibility').visibleListings(candidates))
      .filter(l=>findConfigFor(configsMap,l.crop._id,l.grade));
    const pureOffers = rawListings.map((l) => {
      const cropObjectId = String(l.crop._id);
      const cfg = findConfigFor(configsMap, cropObjectId, l.grade);
      const isLegacyDefault =
        l.wholesale_qty_kg === 0 &&
        l.retail_qty_kg === 0 &&
        l.reason_code === 'ROUTED_WHOLESALE_DEFAULT';

      let wholesaleAvail = l.wholesale_qty_kg;
      if (isLegacyDefault && cfg) {
        const routed = routeAndValidateFarmerOffer(
          { quantity_kg: l.available_kg, asking_price_bdt: l.asking_price_bdt },
          cfg
        );
        wholesaleAvail = routed.wholesale_qty_kg;
      } else if (l.auction_status === 'PENDING' || l.auction_status === 'UNMATCHED') {
        wholesaleAvail = Math.min(l.wholesale_qty_kg || l.available_kg, l.available_kg);
      } else {
        wholesaleAvail = Math.min(l.wholesale_qty_kg, l.available_kg);
      }

      return {
        _db_id: l._id,
        listing_id: l.listing_id,
        farmer_name: l.farmer?.name || 'Unknown Farmer',
        crop_id: cropObjectId,
        crop_code: l.crop?.crop_id || cropObjectId,
        crop_name: l.crop?.name || 'Unknown Crop',
        grade: l.grade,
        delivery_window: l.delivery_window || 'WINDOW-2026-W1',
        hub_id: String(l.hub._id),
        hub_code: l.hub?.hub_id || String(l.hub._id),
        hub_name: l.hub?.name || 'Unknown Hub',
        hub_address: l.hub?.address || '',
        hub_capacity_kg: l.hub?.available_capacity_kg,
        quantity_kg: l.available_kg,
        wholesale_available_kg: wholesaleAvail,
        asking_price_bdt: l.asking_price_bdt,
        createdAt: l.createdAt,
      };
    });

    const pureBids = rawOrders.map((o) => ({
      _db_id: o._id,
      order_id: o.order_id,
      buyer_name: o.buyer?.name || 'Unknown Buyer',
      crop_id: String(o.crop._id),
      crop_code: o.crop?.crop_id || String(o.crop._id),
      crop_name: o.crop?.name || 'Unknown Crop',
      grade: o.grade,
      delivery_window: o.delivery_window,
      hub_id: String(o.hub._id),
      hub_code: o.hub?.hub_id || String(o.hub._id),
      hub_name: o.hub?.name || 'Unknown Hub',
      hub_address: o.hub?.address || '',
      hub_capacity_kg: o.hub?.available_capacity_kg,
      preferred_origin_hub_id: o.preferred_origin_hub ? String(o.preferred_origin_hub._id) : null,
      order_type: o.order_type,
      quantity_kg: o.remaining_kg,
      remaining_kg: o.remaining_kg,
      bid_price_bdt: o.bid_price_bdt,
      createdAt: o.createdAt,
    }));

    const batchId = dry_run
      ? `PREVIEW-${Date.now()}`
      : await Counter.getNextId('auction_batch', 'AUC-');

    const auditResult = runDoubleAuctionBatch({
      batchId,
      deliveryWindow: delivery_window,
      offers: pureOffers,
      bids: pureBids,
      configsMap,
      clearingRuleOverride: clearing_rule || null,
    });

    if (dry_run) {
      return res.json({
        dry_run: true,
        message: 'Dry-run simulation completed.',
        audit: auditResult,
      });
    }



    const matchedByListing = new Map();
    const matchedByOrder = new Map();
    const destHubCapacityUsed = new Map();

    for (const trade of auditResult.trades) {
      matchedByListing.set(
        trade.listing_id,
        Number(((matchedByListing.get(trade.listing_id) || 0) + trade.matched_kg).toFixed(3))
      );
      matchedByOrder.set(
        trade.order_id,
        Number(((matchedByOrder.get(trade.order_id) || 0) + trade.matched_kg).toFixed(3))
      );

      const escrow_ref = await Counter.getNextId('escrow_stub', 'ESC-');
      await EscrowStub.create({
        escrow_ref,
        auction_batch_id: batchId,
        trade_id: trade.trade_id,
        listing_id: trade.listing_id,
        order_id: trade.order_id,
        amount_bdt: trade.total_value_bdt,
      });
    }

    // Deduct receiving capacity at the Destination Hub
    for (const pool of auditResult.pool_summaries) {
      if (pool.cleared_volume_kg > 0 && pool.destination_hub_id) {
        const cfg = findConfigFor(configsMap, pool.crop_id, pool.grade);
        if (!cfg || cfg.enforce_hub_capacity !== false) {
          destHubCapacityUsed.set(
            pool.destination_hub_id,
            Number(((destHubCapacityUsed.get(pool.destination_hub_id) || 0) + pool.cleared_volume_kg).toFixed(3))
          );
        }
      }
    }

    for (const [hubId, usedKg] of destHubCapacityUsed.entries()) {
      const hubDoc = await Hub.findById(hubId);
      if (hubDoc) {
        hubDoc.available_capacity_kg = Math.max(0, Number((hubDoc.available_capacity_kg - usedKg).toFixed(3)));
        await hubDoc.save();
      }
    }

    const outcomeMap = new Map(
      auditResult.order_outcomes.map((out) => [`${out.entity_type}::${out.ref_id}`, out])
    );

    for (const rawL of rawListings) {
      const doc = await CropListing.findById(rawL._id);
      if (!doc) continue;

      const cfg = findConfigFor(configsMap, doc.crop, doc.grade);
      const routing = routeAndValidateFarmerOffer(
        { quantity_kg: doc.available_kg, asking_price_bdt: doc.asking_price_bdt },
        cfg
      );
      const outcome = outcomeMap.get(`FARMER_OFFER::${doc.listing_id}`);
      const filledNow = matchedByListing.get(doc.listing_id) || 0;

      if (routing.valid && doc.available_kg>0)doc.status='AVAILABLE';
      if (!routing.valid) {
        doc.status = 'RESERVED';
        doc.market_channel = 'REJECTED';
        doc.wholesale_qty_kg = 0;
        doc.retail_qty_kg = 0;
        doc.auction_status = 'REJECTED_COLLAR';
        doc.reason_code = routing.reason_code;
        doc.reason_explanation = routing.explanation;
      } else if (outcome?.outcome_status === 'RETAIL_ROUTED') {
        doc.market_channel = 'RETAIL';
        doc.wholesale_qty_kg = 0;
        doc.retail_qty_kg = doc.available_kg;
        doc.auction_status = 'RETAIL_POOL';
        doc.reason_code = outcome.reason_code;
        doc.reason_explanation = outcome.explanation;
      } else if (outcome) {
        const startingWholesale =
          doc.wholesale_qty_kg > 0 ? doc.wholesale_qty_kg : routing.wholesale_qty_kg;
        doc.market_channel = routing.market_channel;
        doc.wholesale_qty_kg = Math.max(0, Number((startingWholesale - filledNow).toFixed(3)));
        if (doc.retail_qty_kg === 0 && routing.retail_qty_kg > 0) {
          doc.retail_qty_kg = routing.retail_qty_kg;
        }
        doc.available_kg = Math.max(0, Number((doc.available_kg - filledNow).toFixed(3)));
        if (doc.available_kg === 0) {
          doc.status = 'SOLD_OUT';
        }
        doc.auction_status = outcome.outcome_status;
        if (outcome.clearing_price_bdt != null) {
          doc.cleared_price_bdt = outcome.clearing_price_bdt;
        }
        doc.reason_code = outcome.reason_code;
        doc.reason_explanation = outcome.explanation;
      }
      await doc.save();
    }

    for (const rawO of rawOrders) {
      const doc = await BuyerOrder.findById(rawO._id);
      if (!doc) continue;

      const outcome = outcomeMap.get(`BUYER_BID::${doc.order_id}`);
      const filledNow = matchedByOrder.get(doc.order_id) || 0;

      if (outcome) {
        if (outcome.outcome_status === 'REJECTED') {
          doc.status = outcome.reason_code.startsWith('COLLAR_') ? 'REJECTED_COLLAR' : 'REJECTED_LOT';
          doc.remaining_kg = 0;
        } else if (outcome.outcome_status === 'RETAIL_ACCEPTED') {
          doc.status = 'RETAIL_ACCEPTED';
        } else {
          doc.filled_kg = Number((doc.filled_kg + filledNow).toFixed(3));
          doc.remaining_kg = Math.max(0, Number((doc.quantity_kg - doc.filled_kg).toFixed(3)));
          doc.status = outcome.outcome_status;
          if (outcome.clearing_price_bdt != null) {
            doc.clearing_price_bdt = outcome.clearing_price_bdt;
          }
        }
        doc.reason_code = outcome.reason_code;
        doc.reason_explanation = outcome.explanation;
        await doc.save();
      }
    }

    const savedAudit = await AuctionBatchAudit.create({...auditResult,triggered_by});
    req.app.get('io')?.emit('auction:updated', { type: 'BATCH_CLEARED', batch_id: batchId });

    res.status(201).json({
      dry_run: false,
      message: `Auction batch ${batchId} cleared ${auditResult.summary.total_cleared_kg} kg across ${auditResult.summary.total_trades_count} trade(s).`,
      audit: savedAudit,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/v1/auctions/escrow-stubs
 */
exports.getEscrowStubs = async (_req, res, next) => {
  try {
    const stubs = await EscrowStub.find().sort({ createdAt: -1 }).limit(50).lean();
    res.json({
      module_boundary: 'Module 3 Escrow & Financial Ledger Stub',
      count: stubs.length,
      stubs,
    });
  } catch (err) {
    next(err);
  }
};