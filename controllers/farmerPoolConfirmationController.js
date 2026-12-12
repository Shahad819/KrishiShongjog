
const mongoose = require('mongoose');

const BuyerDemandPool = require('../models/BuyerDemandPool');
const CropListing = require('../models/CropListing');
const BuyerReservation = require('../models/BuyerReservation');
const { sendNotification } = require('../services/notificationService');

// Only the authenticated farmer who owns the listing
// can confirm harvest availability.
exports.confirmFarmerAvailability = async (req, res, next) => {
  try {
    const { poolId } = req.params;

    // Farmer identity comes from the verified JWT, not req.body.
    const farmerId = req.user?._id;

    if (!mongoose.isValidObjectId(poolId)) {
      return res.status(400).json({
        message: 'A valid demand pool ID is required.',
      });
    }

    if (!farmerId) {
      return res.status(401).json({
        message: 'Authentication required.',
      });
    }

    const pool = await BuyerDemandPool.findById(poolId);

    if (!pool) {
      return res.status(404).json({
        message: 'Demand pool not found.',
      });
    }

    if (!['OPEN', 'READY_TO_LOCK'].includes(pool.status)) {
      return res.status(409).json({
        message: 'This demand pool is no longer accepting farmer confirmation.',
      });
    }

    if (new Date(pool.deadline) <= new Date()) {
      pool.status = 'EXPIRED';
      await pool.save();

      return res.status(409).json({
        message: 'The demand pool deadline has passed.',
      });
    }

    // Verify that the authenticated farmer owns this listing.
    // Do not require AVAILABLE status: reservations may have reduced
    // the remaining stock to zero (SOLD_OUT).
    const listing = await CropListing.findOne({
      _id: pool.listing,
      farmer: farmerId,
    });

    if (!listing) {
      return res.status(403).json({
        message: 'You do not own the crop listing for this demand pool.',
      });
    }

    // Get all active reservations in this pool.
    const reservations = await BuyerReservation.find({
      demand_pool: pool._id,
      status: { $in: ['PENDING', 'CONFIRMED'] },
    });

    // Calculate the total reserved quantity.
    const totalReservedKg = reservations.reduce(
      (total, reservation) => total + Number(reservation.quantity_kg || 0),
      0
    );

    // Count unique buyers.
    const uniqueBuyerIds = new Set(
      reservations.map((reservation) => reservation.buyer.toString())
    );

    // Synchronize pool totals with actual reservation records.
    pool.total_quantity_kg = totalReservedKg;
    pool.total_buyers = uniqueBuyerIds.size;
    pool.farmer_confirmed = true;

    await pool.save();

    // Notify all buyers with active reservations in this pool.
    for (const buyerId of uniqueBuyerIds) {
      try {
        await sendNotification(req.app.get('io'), {
          recipientId: buyerId,
          recipientRole: 'BUYER',
          title: 'কৃষক ফসলের প্রাপ্যতা নিশ্চিত করেছেন',
          message: 'আপনার ডিমান্ড পুলের কৃষক ফসলের প্রাপ্যতা নিশ্চিত করেছেন।',
          type: 'GENERAL',
          poolId: pool._id,
        });
      } catch (notificationError) {
        console.error(
          `Farmer confirmation notification failed for buyer ${buyerId}:`,
          notificationError
        );
      }
    }

    return res.status(200).json({
      message: 'Farmer availability confirmed successfully.',
      farmerConfirmed: true,
      totalReservedKg,
      totalBuyers: uniqueBuyerIds.size,
      pool,
    });
  } catch (error) {
    next(error);
  }
};
