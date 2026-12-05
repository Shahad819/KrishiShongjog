const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    user_id: { type: String, unique: true, required: true },
    name: { type: String, required: true },
    role: { type: String, enum: ['FARMER', 'BUYER', 'HUB_MANAGER', 'ADMIN'], required: true },
    phone: { type: String, unique: true, required: true },
    district: { type: String, required: true },
    // member1.1: Farmer registration details
    village: {
      type: String,
      default: '',
      trim: true,
    },

    registration_method: {
      type: String,
      enum: ['TYPED', 'VOICE', 'EXISTING'],
      default: 'EXISTING',
    },

    // Original Bangla voice answers
    voice_answers_bn: {
      name: { type: String, default: '' },
      phone: { type: String, default: '' },
      village: { type: String, default: '' },
      district: { type: String, default: '' },
    },

    // English translations of voice answers
    voice_answers_en: {
      name: { type: String, default: '' },
      phone: { type: String, default: '' },
      village: { type: String, default: '' },
      district: { type: String, default: '' },
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('User', userSchema);
