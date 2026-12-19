const mongoose = require('mongoose');

const transactionSchema = new mongoose.Schema(
  {
    transaction_id: { type: String, unique: true, required: true },
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true },
    order_id: { type: String, required: true },
    type: {
      type: String,
      enum: ['PAYMENT', 'REFUND', 'SETTLEMENT'],
      required: true,
    },
    status: {
      type: String,
      enum: ['PENDING', 'HELD', 'SETTLED', 'FAILED', 'REFUNDED'],
      required: true,
    },
    amount_bdt: { type: Number, required: true, min: 0 },
    provider: {
      type: String,
      enum: ['BKASH', 'NAGAD', 'PLATFORM_ESCROW'],
      required: true,
    },
    provider_ref: { type: String, required: true },
    reason: { type: String, default: '' },
    meta: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Transaction', transactionSchema);