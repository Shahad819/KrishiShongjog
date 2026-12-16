const mongoose = require('mongoose');
const { ObjectId } = mongoose.Schema.Types;
const schema = new mongoose.Schema(
  {
    source: { type: String, required: true, unique: true },
    farmer: { type: ObjectId, ref: 'User', required: true },
    buyer: { type: ObjectId, ref: 'User', required: true },
    listingId: String,
    crop: String, grade:String,market:String,marketName:String,
    kg: Number,
    rate: Number,
    gross: Number,
    deductions: Number,
    charges: Number,
    payout: Number,
    note: String,
    decision: { type: String, enum: ['Pending', 'Confirmed', 'Disputed'], default: 'Pending' },
    reason: String,
    decidedAt: Date,
    otpHash: { type: String, select: false },
    expires: Date,
    attempts: Number,
    deliveredAt: Date,
    complaint: {
      type: new mongoose.Schema(
        {
          description: String,
          photo: String,
          recordedAt: Date,
          latitude: Number,
          longitude: Number,
        },
        { _id: false },
      ),
    },
  },
  { timestamps: true },
);
module.exports = mongoose.model('PriceReceipt', schema);
