
const mongoose = require('mongoose');

// BuyerDemandPool groups reservations from multiple buyers
// who want to purchase the same crop at an agreed target price.

const buyerDemandPoolSchema = new mongoose.Schema(
  {
    // Unique pool reference.
    pool_id: {
      type: String,
      unique: true,
      required: true,
    },

    // Existing crop listing that buyers want to reserve.
    listing: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CropListing',
      required: true,
    },

    // Minimum combined quantity required before price locking.
    minimum_quantity_kg: {
      type: Number,
      required: true,
      min: 0.01,
      default: 500,
    },

    // Total quantity contributed by all confirmed buyers.
    total_quantity_kg: {
      type: Number,
      default: 0,
      min: 0,
    },

    // Minimum number of unique buyers required.
    minimum_buyers: {
      type: Number,
      required: true,
      min: 1,
      default: 3,
    },

    // Number of unique buyers with confirmed reservations.
    total_buyers: {
      type: Number,
      default: 0,
      min: 0,
    },

    // Target price buyers agree to pay per kilogram.
    target_price_bdt: {
      type: Number,
      required: true,
      min: 0.01,
    },

    // Farmer must confirm availability before price locking.
    farmer_confirmed: {
      type: Boolean,
      default: false,
    },

    // Deadline for buyers to join this demand pool.
    deadline: {
      type: Date,
      required: true,
    },

    // Tracks whether the pool is accepting buyers or completed.
    status: {
      type: String,
      enum: ['OPEN', 'READY_TO_LOCK', 'PRICE_LOCKED', 'EXPIRED', 'CANCELLED'],
      default: 'OPEN',
    },

    // Stores the actual price-locking time.
    price_locked_at: {
      type: Date,
      default: null,
    },
    source: {
      type: String,
      enum: ['MANUAL', 'WEATHER_ADVISORY'],
      default: 'MANUAL',
    },

    weather_advisory: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'WeatherAdvisory',
      default: null,
    },

    advisory_id: {
      type: String,
      default: null,
    },

    delivery_window: {
      type: String,
      default: '',
      trim: true,
    },
  },
  {
    timestamps: true,
  }
);

// Useful indexes for finding pools by listing and status.
buyerDemandPoolSchema.index({ listing: 1, status: 1 });
buyerDemandPoolSchema.index({ deadline: 1, status: 1 });

module.exports = mongoose.model('BuyerDemandPool', buyerDemandPoolSchema);
