const mongoose = require('mongoose');

const cartItemSchema = new mongoose.Schema(
  {
    listing: { type: mongoose.Schema.Types.ObjectId, ref: 'CropListing', required: true },
    quantity_kg: { type: Number, required: true, min: 0.1 },
    unit_price_bdt: { type: Number, required: true, min: 0.01 },
  },
  { _id: false }
);

const cartSchema = new mongoose.Schema(
  {
    buyer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    items: { type: [cartItemSchema], default: [] },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Cart', cartSchema);