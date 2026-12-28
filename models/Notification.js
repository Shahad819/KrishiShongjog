
const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema(
  {
    // The user who receives this notification.
    recipient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },

    recipient_role: {
      type: String,
      enum: ['FARMER', 'BUYER'],
      required: true,
    },

    title: {
      type: String,
      required: true,
      trim: true,
    },

    message: {
      type: String,
      required: true,
      trim: true,
    },

    type: {
      type: String,
      enum: [
        'RESERVATION_CREATED',
        'FARMER_CONFIRMED',
        'PRICE_LOCKED',
        'POOL_UPDATED',
        'GENERAL',
        'WEATHER_EMERGENCY',
      ],
      default: 'GENERAL',
    },

    related_pool: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'BuyerDemandPool',
      default: null,
    },

    related_reservation: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'BuyerReservation',
      default: null,
    },

    // Weather emergency metadata is optional for existing notification records.
    hazard: { type: String, default: null },
    severity: { type: String, enum: ['ADVISORY', 'WARNING', 'CRITICAL', null], default: null },
    district: { type: String, default: null },
    source: { type: String, default: null },
    dedupeKey: { type: String, default: null },

    isRead: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

notificationSchema.index({ recipient: 1, isRead: 1, createdAt: -1 });
notificationSchema.index({ recipient: 1, dedupeKey: 1 }, { unique: true, partialFilterExpression: { dedupeKey: { $type: 'string' } } });

module.exports = mongoose.model('Notification', notificationSchema);
