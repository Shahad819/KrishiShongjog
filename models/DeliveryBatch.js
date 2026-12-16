const mongoose = require('mongoose');
const { Schema } = mongoose;
const grades = ['A', 'B', 'C'];
const decisions = ['Approved', 'Rejected'];

// The original Step 3 inspection fields, with the signed link to this entry.
const inspection = new Schema({
  grade: { type: String, enum: grades, required: true },
  decision: { type: String, enum: decisions, required: true },
  note: { type: String, maxlength: 500, default: '' },
  manager: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  managerId: { type: String, required: true },
  managerName: { type: String, required: true },
  inspectedAt: { type: Date, required: true },
  kind: { type: String, enum: ['Inspection', 'Correction'], required: true },
  digest: { type: String, required: true },
}, { _id: false });

const batchSchema = new Schema({
  _id: String,
  listing: { type: Schema.Types.ObjectId, ref: 'CropListing', required: true },
  hub: { type: Schema.Types.ObjectId, ref: 'Hub', required: true },
  farmer: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  crop: { type: Schema.Types.ObjectId, ref: 'Crop', required: true },
  // Snapshot the delivery label so later marketplace edits do not rewrite history.
  listingId: { type: String, required: true },
  hubName: { type: String, required: true },
  farmerName: { type: String, required: true },
  cropName: { type: String, required: true },
  advertisedGrade: { type: String, enum: grades, required: true },
  quantityKg: { type: Number, required: true },
  receivedAt: { type: Date, required: true },
  inspections: [inspection],
  seal: { type: String, required: true },
});
module.exports = { DeliveryBatch: mongoose.model('DeliveryBatch', batchSchema), grades, decisions };
