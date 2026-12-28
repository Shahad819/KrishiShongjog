const mongoose = require('mongoose');

const orderItemSchema = new mongoose.Schema(
  {
    listing: { type: mongoose.Schema.Types.ObjectId, ref: 'CropListing', required: true },
    listing_id: { type: String, required: true },
    farmer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    farmer_name: { type: String, required: true },
    crop_name: { type: String, required: true },
    grade: { type: String, required: true },
    hub_name: { type: String, required: true },
    quantity_kg: { type: Number, required: true, min: 0.1 },
    unit_price_bdt: { type: Number, required: true, min: 0.01 },
    line_total_bdt: { type: Number, required: true, min: 0.01 },
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    order_id: { type: String, unique: true, required: true },
    buyer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    items: { type: [orderItemSchema], required: true },

    // Pickup / delivery details confirmed at checkout
    pickup_hub: { type: mongoose.Schema.Types.ObjectId, ref: 'Hub', required: true },
    delivery_type: { type: String, enum: ['HUB_PICKUP', 'HOME_DELIVERY'], default: 'HUB_PICKUP' },
    delivery_address: { type: String, default: '' },
    contact_phone: { type: String, required: true },
    notes: { type: String, default: '' },

    // Simplified financial totals
    order_total_bdt: { type: Number, required: true, min: 0 },
    paid_amount_bdt: { type: Number, default: 0, min: 0 },
    refunded_amount_bdt: { type: Number, default: 0, min: 0 },
    platform_fee_pct: { type: Number, default: 2, min: 0, max: 50 },
    platform_fee_bdt: { type: Number, default: 0, min: 0 },
    farmer_payout_bdt: { type: Number, default: 0, min: 0 },

    // Payment & 3-state settlement tracking
    payment_method: { type: String, enum: ['BKASH', 'NAGAD'], required: true },
    payment_status: {
      type: String,
      enum: ['UNPAID', 'PAID', 'FAILED', 'PARTIALLY_REFUNDED', 'REFUNDED'],
      default: 'UNPAID',
    },
    settlement_status: {
      type: String,
      enum: ['PENDING', 'HELD', 'SETTLED'],
      default: 'PENDING',
    },
    ...require('./handoverFields'),
    delivery_confirmed: { type: Boolean, default: false },
    delivery_confirmed_at: { type: Date, default: null },
    settled_at: { type: Date, default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Order', orderSchema);