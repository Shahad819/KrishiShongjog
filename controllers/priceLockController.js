
const mongoose = require('mongoose');

const { lockPoolPrice } = require('../services/priceLockService');
const BuyerDemandPool = require('../models/BuyerDemandPool');
const CropListing = require('../models/CropListing');
const BuyerReservation = require('../models/BuyerReservation');
const { sendNotification } = require('../services/notificationService');

// Only a buyer with an active reservation in the pool can lock its price.
exports.lockPrice = async (req, res, next) => {
  try {
    const { poolId } = req.params;
    const buyerId = req.user?._id;

    if (!mongoose.isValidObjectId(poolId)) {
      return res.status(400).json({
        message: 'Invalid demand pool ID.',
      });
    }

    if (!buyerId || req.user.role !== 'BUYER') {
      return res.status(403).json({
        message: 'Only authenticated buyers can lock demand pool prices.',
      });
    }

    // Confirm that the pool exists.
    const pool = await BuyerDemandPool.findById(poolId);

    if (!pool) {
      return res.status(404).json({
        message: 'Demand pool not found.',
      });
    }

    // The requesting buyer must have an active reservation in this pool.
    const buyerReservation = await BuyerReservation.findOne({
      demand_pool: poolId,
      buyer: buyerId,
      status: { $in: ['PENDING', 'CONFIRMED'] },
    });

    if (!buyerReservation) {
      return res.status(403).json({
        message: 'You must have an active reservation in this demand pool to lock its price.',
      });
    }

    // Execute the existing price-lock service.
    const result = await lockPoolPrice(poolId);

    if (!result.success) {
      return res.status(409).json(result);
    }

    // Notify the farmer and participating buyers after successful locking.
    try {
      const lockedPool = result.pool;

      const listing = await CropListing.findById(lockedPool.listing)
        .select('farmer');

      const reservations = await BuyerReservation.find({
        demand_pool: lockedPool._id,
        status: { $in: ['PENDING', 'CONFIRMED'] },
      }).select('buyer');

      const io = req.app.get('io');

      // Notify the farmer.
      if (listing && listing.farmer) {
        try {
          await sendNotification(io, {
            recipientId: listing.farmer,
            recipientRole: 'FARMER',
            title: 'ডিমান্ড পুলের মূল্য লক হয়েছে',
            message: `আপনার ফসলের মূল্য প্রতি কেজি ${lockedPool.target_price_bdt} টাকা নির্ধারণ করে লক করা হয়েছে।`,
            type: 'GENERAL',
            poolId: lockedPool._id,
          });
        } catch (notificationError) {
          console.error(
            'Farmer price-lock notification failed:',
            notificationError
          );
        }
      }

      // Notify every unique participating buyer.
      const uniqueBuyerIds = new Set(
        reservations.map((reservation) => reservation.buyer.toString())
      );

      for (const participatingBuyerId of uniqueBuyerIds) {
        try {
          await sendNotification(io, {
            recipientId: participatingBuyerId,
            recipientRole: 'BUYER',
            title: 'ডিমান্ড পুলের মূল্য লক হয়েছে',
            message: `আপনার ডিমান্ড পুলের মূল্য প্রতি কেজি ${lockedPool.target_price_bdt} টাকা লক হয়েছে।`,
            type: 'GENERAL',
            poolId: lockedPool._id,
          });
        } catch (notificationError) {
          console.error(
            `Buyer price-lock notification failed for ${participatingBuyerId}:`,
            notificationError
          );
        }
      }
    } catch (notificationError) {
      // Notification failures must not undo a successful price lock.
      console.error(
        'Price-lock notification process failed:',
        notificationError
      );
    }

    return res.status(200).json(result);
  } catch (error) {
    if (error.message === 'Demand pool not found.') {
      return res.status(404).json({
        message: error.message,
      });
    }

    if (
      error.message.includes('already been locked') ||
      error.message.includes('not available') ||
      error.message.includes('status changed')
    ) {
      return res.status(409).json({
        message: error.message,
      });
    }

    next(error);
  }
};
