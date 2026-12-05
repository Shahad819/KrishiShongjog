const mongoose = require('mongoose');

const hubSchema = new mongoose.Schema(
  {
    hub_id: { type: String, unique: true, required: true },
    name: { type: String, required: true },
    district: { type: String, required: true },
    address: { type: String, required: true },
    latitude: { type: Number, required: true },
    longitude: { type: Number, required: true },
    total_capacity_kg: { type: Number, required: true },
    available_capacity_kg: { type: Number, required: true },
    is_active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Hub', hubSchema);