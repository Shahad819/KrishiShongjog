const mongoose = require('mongoose');
const { Schema } = mongoose;
const config = new Schema(
  {
    _id: String,
    villages: [Object],
    markets: [Object],
    vehicles: [Object],
    quotes: [Object],
    factor: Number,
    minutes: Number,
    revision: Number,
  },
  { minimize: false },
);
const common = {
  farmer: { type: Schema.Types.ObjectId, ref: 'User' },
  market: String,
  date: String,
  crop: String,
  grade: String,
  kg: Number,
};
const report = new Schema(
  { ...common, price: Number, evidence: Boolean, photo: String, status: String },
  { timestamps: true },
);
const visit = new Schema({ ...common, status: String }, { timestamps: true });
report.index({ farmer: 1, date: 1, crop: 1, grade: 1, market: 1 }, { unique: true });
visit.index({ farmer: 1, date: 1, crop: 1, grade: 1 }, { unique: true });
module.exports = {
  Config: mongoose.model('HaatConfig', config),
  Report: mongoose.model('HaatReport', report),
  Visit: mongoose.model('HaatVisit', visit),
};
