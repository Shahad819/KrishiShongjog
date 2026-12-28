const mongoose = require('mongoose');

const { DeliveryBatch } = require('./DeliveryBatch');

const cropListingSchema = new mongoose.Schema(
  {
    // The listing and its first signed inspection batch are inserted atomically.
    initialBatch: { type: DeliveryBatch.schema, select: false },
    listing_id: { type: String, unique: true, required: true },
    farmer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    crop: { type: mongoose.Schema.Types.ObjectId, ref: 'Crop', required: true },
    hub: { type: mongoose.Schema.Types.ObjectId, ref: 'Hub', required: true },
    grade: { type: String, enum: ['A', 'B', 'C'], required: true },
    quantity_kg: { type: Number, required: true },
    available_kg: { type: Number, required: true },
    asking_price_bdt: { type: Number, required: true },
    harvest_date: { type: Date, required: true },
    status: { type: String, enum: ['AVAILABLE', 'RESERVED', 'SOLD_OUT'], default: 'AVAILABLE' },
    delivery_window: { type: String, default: 'WINDOW-2026-W1', trim: true },
    market_channel: {
      type: String,
      enum: ['WHOLESALE', 'RETAIL', 'SPLIT', 'REJECTED'],
      default: 'WHOLESALE',
    },
    wholesale_qty_kg: { type: Number, default: 0 },
    retail_qty_kg: { type: Number, default: 0 },
    auction_status: {
      type: String,
      enum: ['PENDING', 'MATCHED', 'PARTIAL_FILL', 'UNMATCHED', 'REJECTED_COLLAR', 'RETAIL_POOL'],
      default: 'PENDING',
    },
    cleared_price_bdt: { type: Number, default: null },
    reason_code: { type: String, default: 'ROUTED_WHOLESALE_DEFAULT' },
    reason_explanation: {
      type: String,
      default: 'Existing listing queued for wholesale auction evaluation.',
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('CropListing', cropListingSchema);