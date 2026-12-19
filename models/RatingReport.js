const mongoose = require('mongoose');

const ratingReportSchema = new mongoose.Schema({
  report_id: { type: String, unique: true, required: true },
  target_user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  target_role: { type: String, enum: ['FARMER', 'BUYER'], required: true },
  report_type: { type: String, enum: ['HUB_REPORT', 'ADMIN_COMPLAINT'], default: 'HUB_REPORT' },
  order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', default: null },
  description: { type: String, required: true, trim: true, maxlength: 1000 },
  status: { type: String, enum: ['VERIFIED', 'DISMISSED'], default: 'VERIFIED' },
  created_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

module.exports = mongoose.model('RatingReport', ratingReportSchema);
