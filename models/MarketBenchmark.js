const mongoose = require('mongoose');

const marketBenchmarkSchema = new mongoose.Schema(
  {
    benchmark_id: { type: String, unique: true, required: true },
    crop: { type: mongoose.Schema.Types.ObjectId, ref: 'Crop', required: true },
    grade: { type: String, enum: ['A', 'B', 'C'], required: true },
    benchmark_price_bdt: { type: Number, required: true },
    publishedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    source: { type: String, trim: true, maxlength: 160 },
    recorded_date: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

module.exports = mongoose.model('MarketBenchmark', marketBenchmarkSchema);