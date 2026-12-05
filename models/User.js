const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    user_id: { type: String, unique: true, required: true },
    name: { type: String, required: true },
    role: { type: String, enum: ['FARMER', 'BUYER', 'HUB_MANAGER', 'ADMIN'], required: true },
    phone: { type: String, unique: true, required: true },
    district: { type: String, required: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('User', userSchema);