const mongoose = require('mongoose');

const cropListingSchema = new mongoose.Schema(
  {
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
  },
  { timestamps: true }
);

module.exports = mongoose.model('CropListing', cropListingSchema);