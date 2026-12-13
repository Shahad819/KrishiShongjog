const mongoose = require('mongoose');

const poolSummarySchema = new mongoose.Schema(
  {
    pool_key: String,
    crop_id: String,
    crop_name: String,
    grade: String,
    delivery_window: String,
    origin_hub_id: String,
    origin_hub_name: String,
    destination_hub_id: String,
    destination_hub_name: String,
    route_type: String,
    hub_capacity_kg: Number,
    p_ref_bdt: Number,
    f_max_bdt: Number,
    b_min_bdt: Number,
    wholesale_threshold_kg: Number,
    clearing_rule: String,
    clearing_price_bdt: Number,
    cleared_volume_kg: Number,
    matched_pairs_count: Number,
    status: String,
    reason_code: String,
    explanation: String,
  },
  { _id: false }
);

const tradeAuditSchema = new mongoose.Schema(
  {
    trade_id: String,
    pool_key: String,
    crop_name: String,
    grade: String,
    delivery_window: String,
    origin_hub_name: String,
    destination_hub_name: String,
    destination_hub_address: String,
    route_type: String,
    listing_id: String,
    farmer_name: String,
    farmer_floor_bdt: Number,
    order_id: String,
    buyer_name: String,
    buyer_ceiling_bdt: Number,
    matched_kg: Number,
    clearing_price_bdt: Number,
    total_value_bdt: Number,
    is_partial_offer: Boolean,
    is_partial_bid: Boolean,
    explanation: String,
  },
  { _id: false }
);

const orderOutcomeSchema = new mongoose.Schema(
  {
    entity_type: { type: String, enum: ['FARMER_OFFER', 'BUYER_BID'] },
    ref_id: String,
    party_name: String,
    pool_key: String,
    requested_kg: Number,
    filled_kg: Number,
    unfilled_kg: Number,
    limit_price_bdt: Number,
    clearing_price_bdt: Number,
    outcome_status: String,
    reason_code: String,
    explanation: String,
  },
  { _id: false }
);

const auctionBatchAuditSchema = new mongoose.Schema(
  {
    batch_id: { type: String, unique: true, required: true },
    delivery_window: { type: String, required: true },
    clearing_rule: { type: String, default: 'MIDPOINT' },
    triggered_by: { type: String, default: 'ADMIN' },
    summary: {
      total_offers_evaluated: Number,
      total_bids_evaluated: Number,
      matched_pools_count: Number,
      total_trades_count: Number,
      total_cleared_kg: Number,
      weighted_avg_clearing_price_bdt: Number,
      rejected_count: Number,
      unmatched_count: Number,
      partial_fill_count: Number,
    },
    pool_summaries: [poolSummarySchema],
    trades: [tradeAuditSchema],
    order_outcomes: [orderOutcomeSchema],
  },
  { timestamps: true }
);

module.exports = mongoose.model('AuctionBatchAudit', auctionBatchAuditSchema);