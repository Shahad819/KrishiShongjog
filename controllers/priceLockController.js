
const mongoose = require('mongoose');

const { lockPoolPrice } = require('../services/priceLockService');
const BuyerDemandPool = require('../models/BuyerDemandPool');
const CropListing = require('../models/CropListing');
const BuyerReservation = require('../models/BuyerReservation');
const { sendNotification } = require('../services/notificationService');

// Only an authenticated administrator may perform the final price lock.
exports.lockPrice = async (req, res, next) => {
  try {
    const { poolId } = req.params;
    const adminId = req.user?._id;

    if (!mongoose.isValidObjectId(poolId)) {
      return res.status(400).json({
        message: 'Invalid demand pool ID.',
      });
    }

    if (!adminId || req.user.role !== 'ADMIN') {
      return res.status(403).json({
        message: 'Only an authenticated admin can lock demand pool prices.',
      });
    }

    // Confirm that the pool exists.
    const pool = await BuyerDemandPool.findById(poolId);

    if (!pool) {
      return res.status(404).json({
        message: 'Demand pool not found.',
      });
    }

    // Admin performs the final lock after reviewing the pool readiness conditions.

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
            title: `Price locked`,
            message: `Agreed price locked at BDT ${lockedPool.target_price_bdt}/kg.`,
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
            title: `Price locked`,
            message: `Agreed price locked at BDT ${lockedPool.target_price_bdt}/kg.`,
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
