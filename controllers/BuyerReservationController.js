
const mongoose = require('mongoose');

const CropListing = require('../models/CropListing');
const BuyerReservation = require('../models/BuyerReservation');
const BuyerDemandPool = require('../models/BuyerDemandPool');
const Counter = require('../models/Counter');
const { sendNotification } = require('../services/notificationService');

// Create a reservation for an existing crop listing.
// Buyer identity is taken from the verified JWT.
exports.createReservation = async (req, res, next) => {
  let listingId;
  let quantityKg;
  let quantityDeducted = false;
  let reservationCreated = false;

  try {
    const buyerId = req.user?._id;

    const {
      listingId: requestedListingId,
      quantityKg: requestedQuantity,
      demandPoolId,
    } = req.body;

    listingId = requestedListingId;
    quantityKg = Number(requestedQuantity);

    // Verify authenticated buyer.
    if (!buyerId || req.user.role !== 'BUYER') {
      return res.status(403).json({
        message: 'Only authenticated buyers can make reservations.',
      });
    }

    // Validate required information.
    if (
      !listingId ||
      !Number.isFinite(quantityKg) ||
      quantityKg <= 0
    ) {
      return res.status(400).json({
        message: 'Listing ID and a valid reservation quantity are required.',
      });
    }

    if (!mongoose.isValidObjectId(listingId)) {
      return res.status(400).json({
        message: 'Invalid listing ID.',
      });
    }

    // Find the listing and ensure it is available.
    const listing = await CropListing.findOne({
      _id: listingId,
      status: 'AVAILABLE',
    });

    if (!listing) {
      return res.status(404).json({
        message: 'Crop listing not found or unavailable.',
      });
    }

    // Check currently available quantity.
    if (quantityKg > listing.available_kg) {
      return res.status(400).json({
        message: `Only ${listing.available_kg} kg is currently available.`,
      });
    }

    // If a demand pool is supplied, verify that it belongs to this listing.
    let demandPool = null;

    if (demandPoolId) {
      if (!mongoose.isValidObjectId(demandPoolId)) {
        return res.status(400).json({
          message: 'Invalid demand pool ID.',
        });
      }

      demandPool = await BuyerDemandPool.findOne({
        _id: demandPoolId,
        listing: listingId,
        status: 'OPEN',
        deadline: { $gt: new Date() },
      });

      if (!demandPool) {
        return res.status(400).json({
          message: 'This demand pool is unavailable or its deadline has passed.',
        });
      }
    }

    // Use the pool target price when joining a demand pool.
    const reservationPrice = demandPool
      ? demandPool.target_price_bdt
      : listing.asking_price_bdt;

    // Atomically reduce available quantity to prevent over-reservation.
    const updatedListing = await CropListing.findOneAndUpdate(
      {
        _id: listingId,
        status: 'AVAILABLE',
        available_kg: { $gte: quantityKg },
      },
      {
        $inc: { available_kg: -quantityKg },
      },
      { new: true }
    );

    if (!updatedListing) {
      return res.status(409).json({
        message: 'The available quantity changed. Please refresh and try again.',
      });
    }

    quantityDeducted = true;

    // Mark the listing as sold out only when no quantity remains.
    if (updatedListing.available_kg <= 0) {
      await CropListing.updateOne(
        { _id: listingId, available_kg: 0 },
        { $set: { status: 'SOLD_OUT' } }
      );
    }

    // Generate a unique reservation ID using the existing Counter model.
    const reservation_id = await Counter.getNextId(
      'reservationId',
      'RES'
    );

    // Create reservation using the authenticated buyer's database ID.
    const reservation = await BuyerReservation.create({
      reservation_id,
      buyer: buyerId,
      listing: listingId,
      quantity_kg: quantityKg,
      price_per_kg_bdt: reservationPrice,
      demand_pool: demandPool ? demandPool._id : null,
      status: 'PENDING',
    });

    reservationCreated = true;

    // Update demand pool quantity and unique buyer count.
    if (demandPool) {
      const previousReservation = await BuyerReservation.findOne({
        _id: { $ne: reservation._id },
        demand_pool: demandPool._id,
        buyer: buyerId,
        status: { $in: ['PENDING', 'CONFIRMED'] },
      });

      await BuyerDemandPool.updateOne(
        {
          _id: demandPool._id,
          status: 'OPEN',
        },
        {
          $inc: {
            total_quantity_kg: quantityKg,
            ...(previousReservation ? {} : { total_buyers: 1 }),
          },
        }
      );
    }

    // Notify the farmer that a buyer has reserved crops.
    try {
      await sendNotification(req.app.get('io'), {
        recipientId: listing.farmer,
        recipientRole: 'FARMER',
        title: 'নতুন ফসল সংরক্ষণের অনুরোধ',
        message: `একজন ক্রেতা ${quantityKg} কেজি ফসল সংরক্ষণ করেছেন।`,
        type: 'GENERAL',
        poolId: demandPool ? demandPool._id : null,
        reservationId: reservation._id,
      });
    } catch (notificationError) {
      console.error('Reservation notification failed:', notificationError);
    }

    return res.status(201).json({
      message: 'Reservation created successfully.',
      reservation,
      remaining_quantity_kg: updatedListing.available_kg,
    });
  } catch (error) {
    // Restore stock only if the reservation itself was not created.
    // Do not restore stock while leaving a successfully created reservation.
    if (quantityDeducted && !reservationCreated && listingId && quantityKg > 0) {
      try {
        await CropListing.updateOne(
          { _id: listingId },
          {
            $inc: { available_kg: quantityKg },
            $set: { status: 'AVAILABLE' },
          }
        );
      } catch (restoreError) {
        console.error('Could not restore listing quantity:', restoreError);
      }
    }

    next(error);
  }
};

// Buyers can view only their own reservations.
// Admins can review all reservations.
exports.getBuyerReservations = async (req, res, next) => {
  try {
    let query = {};

    if (req.user.role === 'BUYER') {
      // Ignore the buyerId in the URL and use the authenticated identity.
      query.buyer = req.user._id;
    } else if (req.user.role === 'ADMIN') {
      // Admin can review all reservations.
      query = {};
    } else {
      return res.status(403).json({
        message: 'You are not allowed to view buyer reservations.',
      });
    }

    const reservations = await BuyerReservation.find(query)
      .populate({
        path: 'listing',
        populate: [
          { path: 'crop', select: 'name category' },
          { path: 'farmer', select: 'name phone district' },
          { path: 'hub', select: 'name' },
        ],
      })
      .populate('demand_pool')
      .sort({ createdAt: -1 });

    return res.status(200).json({
      count: reservations.length,
      reservations,
    });
  } catch (error) {
    next(error);
  }
};
