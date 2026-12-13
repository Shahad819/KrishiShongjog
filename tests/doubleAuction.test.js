const test = require('node:test');
const assert = require('node:assert/strict');
const {
  computeCollarBounds,
  routeAndValidateFarmerOffer,
  validateBuyerOrder,
  runDoubleAuctionBatch,
} = require('../services/doubleAuctionEngine');

const baseRiceConfig = {
  wholesale_threshold_kg: 500,
  retail_max_cap_kg: 200,
  allow_split_routing: true,
  retail_split_ratio_pct: 20,
  ...computeCollarBounds({ p_ref_bdt: 70, alpha_pct: 10, beta_pct: 10 }), // F_max=77, B_min=63
  clearing_rule: 'MIDPOINT',
  enforce_hub_capacity: true,
};

test('Auto-routes farmer offers into RETAIL, WHOLESALE, SPLIT, or REJECTED_COLLAR', () => {
  const retail = routeAndValidateFarmerOffer({ quantity_kg: 180, asking_price_bdt: 72 }, baseRiceConfig);
  assert.equal(retail.valid, true);
  assert.equal(retail.market_channel, 'RETAIL');
  assert.equal(retail.retail_qty_kg, 180);

  const split = routeAndValidateFarmerOffer({ quantity_kg: 1000, asking_price_bdt: 68 }, baseRiceConfig);
  assert.equal(split.valid, true);
  assert.equal(split.market_channel, 'SPLIT');
  assert.equal(split.retail_qty_kg, 200);
  assert.equal(split.wholesale_qty_kg, 800);

  const rejected = routeAndValidateFarmerOffer({ quantity_kg: 900, asking_price_bdt: 80 }, baseRiceConfig);
  assert.equal(rejected.valid, false);
  assert.equal(rejected.reason_code, 'COLLAR_FARMER_ABOVE_FMAX');
});

test('Enforces buyer MOQ, retail cap, and B_min price collar', () => {
  const lowMoq = validateBuyerOrder({ order_type: 'WHOLESALE', quantity_kg: 300, bid_price_bdt: 70 }, baseRiceConfig);
  assert.equal(lowMoq.valid, false);
  assert.equal(lowMoq.reason_code, 'LOT_WHOLESALE_BELOW_MOQ');

  const highRetail = validateBuyerOrder({ order_type: 'RETAIL', quantity_kg: 250, bid_price_bdt: 70 }, baseRiceConfig);
  assert.equal(highRetail.valid, false);
  assert.equal(highRetail.reason_code, 'LOT_RETAIL_EXCEEDS_CAP');

  const lowBid = validateBuyerOrder({ order_type: 'WHOLESALE', quantity_kg: 600, bid_price_bdt: 60 }, baseRiceConfig);
  assert.equal(lowBid.valid, false);
  assert.equal(lowBid.reason_code, 'COLLAR_BUYER_BELOW_BMIN');
});

test('Matches Origin Hub (Bogura) to Destination Hub (Dhaka) at Uniform P* and logs all outcomes', () => {
  const configsMap = new Map([['CROP1_ALL', baseRiceConfig]]);

  const offers = [
    {
      listing_id: 'L1',
      farmer_name: 'Karim (Bogura)',
      crop_id: 'CROP1',
      crop_name: 'Miniket Rice',
      grade: 'A',
      delivery_window: 'W1',
      hub_id: 'BOGURA_HUB',
      hub_name: 'Bogura North Hub',
      hub_capacity_kg: 5000,
      quantity_kg: 600,
      wholesale_available_kg: 600,
      asking_price_bdt: 66,
      createdAt: '2026-12-01T08:00:00Z',
    },
    {
      listing_id: 'L2',
      farmer_name: 'Rahima (Bogura)',
      crop_id: 'CROP1',
      crop_name: 'Miniket Rice',
      grade: 'A',
      delivery_window: 'W1',
      hub_id: 'BOGURA_HUB',
      hub_name: 'Bogura North Hub',
      hub_capacity_kg: 5000,
      quantity_kg: 700,
      wholesale_available_kg: 700,
      asking_price_bdt: 70,
      createdAt: '2026-12-01T09:00:00Z',
    },
    {
      listing_id: 'L3',
      farmer_name: 'Grade-B Farmer',
      crop_id: 'CROP1',
      crop_name: 'Miniket Rice',
      grade: 'B',
      delivery_window: 'W1',
      hub_id: 'BOGURA_HUB',
      hub_name: 'Bogura North Hub',
      hub_capacity_kg: 5000,
      quantity_kg: 600,
      wholesale_available_kg: 600,
      asking_price_bdt: 64,
      createdAt: '2026-12-01T07:00:00Z',
    },
  ];

  const bids = [
    {
      order_id: 'B1',
      buyer_name: 'Dhaka Fresh Mart',
      crop_id: 'CROP1',
      crop_name: 'Miniket Rice',
      grade: 'A',
      delivery_window: 'W1',
      hub_id: 'DHAKA_HUB', // Destination Hub in Dhaka receiving from Bogura Origin Hub
      hub_name: 'Karwan Bazar Central Hub',
      hub_capacity_kg: 8000,
      order_type: 'WHOLESALE',
      quantity_kg: 900,
      remaining_kg: 900,
      bid_price_bdt: 74,
      createdAt: '2026-12-01T08:30:00Z',
    },
    {
      order_id: 'B2',
      buyer_name: 'Lowball Trader',
      crop_id: 'CROP1',
      crop_name: 'Miniket Rice',
      grade: 'A',
      delivery_window: 'W1',
      hub_id: 'DHAKA_HUB',
      hub_name: 'Karwan Bazar Central Hub',
      hub_capacity_kg: 8000,
      order_type: 'WHOLESALE',
      quantity_kg: 500,
      remaining_kg: 500,
      bid_price_bdt: 65,
      createdAt: '2026-12-01T09:30:00Z',
    },
  ];

  const audit = runDoubleAuctionBatch({
    batchId: 'AUC-TEST',
    deliveryWindow: 'W1',
    offers,
    bids,
    configsMap,
  });

  // Bogura North Hub -> Karwan Bazar Central Hub inter-hub match at P* = 72.00
  assert.equal(audit.summary.total_cleared_kg, 900);
  assert.equal(audit.trades.length, 2);
  assert.equal(audit.trades[0].origin_hub_name, 'Bogura North Hub');
  assert.equal(audit.trades[0].destination_hub_name, 'Karwan Bazar Central Hub');
  assert.equal(audit.trades[0].route_type, 'INTER_HUB_TRANSFER');
  assert.equal(audit.trades[0].clearing_price_bdt, 72);
  assert.equal(audit.trades[1].clearing_price_bdt, 72);

  assert.equal(audit.order_outcomes.length, 5);
  const l2Outcome = audit.order_outcomes.find((o) => o.ref_id === 'L2');
  assert.equal(l2Outcome.outcome_status, 'PARTIAL_FILL');
  assert.equal(l2Outcome.filled_kg, 300);
  assert.equal(l2Outcome.unfilled_kg, 400);
});