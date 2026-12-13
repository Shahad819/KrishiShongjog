const mongoose = require('mongoose');

const buyerOrderSchema = new mongoose.Schema(
  {
    order_id: { type: String, unique: true, required: true },
    buyer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    crop: { type: mongoose.Schema.Types.ObjectId, ref: 'Crop', required: true },
    hub: { type: mongoose.Schema.Types.ObjectId, ref: 'Hub', required: true }, // Destination / Receiving Hub
    preferred_origin_hub: { type: mongoose.Schema.Types.ObjectId, ref: 'Hub', default: null }, // null = Any feasible origin hub
    grade: { type: String, enum: ['A', 'B', 'C'], required: true },
    delivery_window: { type: String, required: true, default: 'WINDOW-2026-W1', trim: true },
    order_type: { type: String, enum: ['WHOLESALE', 'RETAIL'], required: true },

    quantity_kg: { type: Number, required: true, min: 0.1 },
    filled_kg: { type: Number, default: 0, min: 0 },
    remaining_kg: { type: Number, required: true, min: 0 },

    bid_price_bdt: { type: Number, required: true, min: 0.01 },
    clearing_price_bdt: { type: Number, default: null },

    status: {
      type: String,
      enum: [
        'VALIDATED',
        'MATCHED',
        'PARTIAL_FILL',
        'UNMATCHED',
        'REJECTED_COLLAR',
        'REJECTED_LOT',
        'RETAIL_ACCEPTED',
      ],
      default: 'VALIDATED',
    },
    reason_code: { type: String, required: true },
    reason_explanation: { type: String, required: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('BuyerOrder', buyerOrderSchema);