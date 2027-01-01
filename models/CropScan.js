const mongoose = require('mongoose');
const schema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    crop: String,
    provider: { type: String, enum: ['local', 'external'], required: true },
    version: String,
    uncertain: Boolean,
    predictions: [{ _id: false, label: String, score: Number, code: String }],
  },
  { timestamps: true },
);
schema.index({ owner: 1, createdAt: -1 });
module.exports = mongoose.model('CropScan', schema);
