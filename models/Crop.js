const mongoose = require('mongoose');

const cropSchema = new mongoose.Schema(
  {
    crop_id: { type: String, unique: true, required: true },
    name: { type: String, required: true },
    bangla_name: { type: String },
    category: { type: String, enum: ['Grain', 'Vegetable', 'Spice'], required: true },
    unit: { type: String, default: 'kg' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Crop', cropSchema);