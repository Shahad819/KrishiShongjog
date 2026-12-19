const mongoose = require('mongoose');

const demandPoolConfirmationSchema = new mongoose.Schema(
  {
    status: { type: String, default: 'DEMAND_POOL_CREATED' },
    message: { type: String, default: 'Demand pool is created' },
    reference_id: { type: String, required: true },
    advisory_id: { type: String, required: true },
    crop_id: { type: String, required: true },
    crop_name: { type: String, required: true },
    farmer_id: { type: String, default: '' },
    farmer_name: { type: String, default: '' },
    delivery_window: { type: String, required: true },
    region_name: { type: String, required: true },
    risk_score: { type: Number, required: true },
    recommendation: { type: String, required: true },
    created_at: { type: Date, default: Date.now },
  },
  { _id: false }
);

const weatherAdvisorySchema = new mongoose.Schema(
  {
    advisory_id: { type: String, unique: true, required: true },
    snapshot: { type: mongoose.Schema.Types.ObjectId, ref: 'WeatherForecastSnapshot', required: true },
    farmer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    crop: { type: mongoose.Schema.Types.ObjectId, ref: 'Crop', required: true },
    hub: { type: mongoose.Schema.Types.ObjectId, ref: 'Hub', default: null },
    region_name: { type: String, required: true },
    delivery_window: { type: String, required: true, trim: true },

    risk_score: { type: Number, required: true, min: 0, max: 1 },
    risk_threshold: { type: Number, required: true, min: 0, max: 1, default: 0.6 },
    recommendation: { type: String, enum: ['NORMAL', 'HOLD', 'HARVEST_EARLY'], required: true },
    model_source: { type: String, enum: ['PYTORCH_GRU', 'DETERMINISTIC_FALLBACK'], required: true },
    model_version: { type: String, required: true },
    probabilities: {
      NORMAL: { type: Number, default: 0 },
      HOLD: { type: Number, default: 0 },
      HARVEST_EARLY: { type: Number, default: 0 },
    },
    fallback_reason: { type: String, default: null },
    explanation: { type: String, required: true },
    weather_summary: {
      avg_temp_c: Number,
      max_temp_c: Number,
      total_precipitation_mm: Number,
      total_rain_mm: Number,
      peak_3h_rain_mm: Number,
      avg_humidity_pct: Number,
      max_wind_gust_kmh: Number,
    },

    popup_required: { type: Boolean, default: false },
    farmer_decision: {
      type: String,
      enum: ['AWAITING_DECISION', 'HOLD', 'CREATE_DEMAND_POOL'],
      default: 'AWAITING_DECISION',
    },
    decision_at: { type: Date, default: null },
    decision_note: { type: String, default: '' },

    demand_pool_created: { type: Boolean, default: false },
    demand_pool_confirmation: { type: demandPoolConfirmationSchema, default: null },
  },
  { timestamps: true }
);

// Prevent duplicate demand pool creation confirmations for the same crop + delivery window
weatherAdvisorySchema.index(
  { crop: 1, delivery_window: 1 },
  { unique: true, partialFilterExpression: { demand_pool_created: true } }
);

module.exports = mongoose.model('WeatherAdvisory', weatherAdvisorySchema);