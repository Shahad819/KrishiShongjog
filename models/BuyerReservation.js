
const mongoose = require('mongoose');

// BuyerReservation stores each buyer's reservation of an existing crop listing.
// It references the existing User and CropListing models instead of duplicating them.

const buyerReservationSchema = new mongoose.Schema(
  {  // Unique human-readable reservation reference.
    reservation_id: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    // Unique reference to the buyer who makes the reservation.
    buyer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },

    // Existing harvest/listing selected by the buyer.
    listing: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CropListing',
      required: true,
    },

    // Buyer-selected receiving hub for shared-truck delivery.
    delivery_hub: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Hub',
      default: null,
    },

    // Quantity reserved by this buyer, always stored in kilograms.
    quantity_kg: {
      type: Number,
      required: true,
      min: 0.01,
    },

    // Preserve the agreed price at the time of reservation.
    price_per_kg_bdt: {
      type: Number,
      required: true,
      min: 0.01,
    },

    // Optional reference to the demand pool associated with this reservation.
    // This can be populated after the BuyerDemandPool model is created.
    demand_pool: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'BuyerDemandPool',
      default: null,
    },

    // Tracks the reservation lifecycle.
    status: {
      type: String,
      enum: ['PENDING', 'CONFIRMED', 'CANCELLED'],
      default: 'PENDING',
    },

    // Stores the time when the buyer's reservation was confirmed.
    confirmed_at: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Indexes make it easier to retrieve a buyer's reservations
// and all reservations associated with a particular listing.
buyerReservationSchema.index({ buyer: 1, createdAt: -1 });
buyerReservationSchema.index({ listing: 1, status: 1 });
buyerReservationSchema.index({ demand_pool: 1 });

module.exports = mongoose.model('BuyerReservation', buyerReservationSchema);
