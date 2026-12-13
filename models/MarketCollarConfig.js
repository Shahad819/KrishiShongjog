const mongoose = require('mongoose');

const marketCollarConfigSchema = new mongoose.Schema(
  {
    config_id: { type: String, unique: true, required: true },
    crop: { type: mongoose.Schema.Types.ObjectId, ref: 'Crop', required: true },
    grade: { type: String, enum: ['ALL', 'A', 'B', 'C'], default: 'ALL' },
    batch_label: { type: String, default: 'DEFAULT', trim: true },

    // Dual-market lot & routing thresholds
    wholesale_threshold_kg: { type: Number, required: true, min: 1 },
    retail_max_cap_kg: { type: Number, default: null },
    allow_split_routing: { type: Boolean, default: false },
    retail_split_ratio_pct: { type: Number, default: 0, min: 0, max: 50 },

    // Price collar parameters (BDT per kg)
    p_ref_bdt: { type: Number, required: true, min: 0.01 },
    alpha_pct: { type: Number, default: 10, min: 0, max: 100 }, // Farmer ceiling buffer: F_max = P_ref * (1 + alpha)
    beta_pct: { type: Number, default: 10, min: 0, max: 100 },  // Buyer floor buffer: B_min = P_ref * (1 - beta)
    f_max_bdt: { type: Number, required: true, min: 0.01 },
    b_min_bdt: { type: Number, required: true, min: 0.01 },

    // Clearing & capacity policy
    clearing_rule: {
      type: String,
      enum: ['MIDPOINT', 'FARMER_FAVOR', 'BUYER_FAVOR'],
      default: 'MIDPOINT',
    },
    enforce_hub_capacity: { type: Boolean, default: true },
    is_active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

marketCollarConfigSchema.index({ crop: 1, grade: 1, batch_label: 1 }, { unique: true });

module.exports = mongoose.model('MarketCollarConfig', marketCollarConfigSchema);