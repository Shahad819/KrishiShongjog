
const BuyerDemandPool = require('../models/BuyerDemandPool');
const BuyerReservation = require('../models/BuyerReservation');

// Checks the price-lock conditions.
// The customer/stock requirement is:
// At least 3 unique buyers OR available crop quantity is 0 kg.
//
// Target-price agreement, farmer confirmation, and deadline
// are still mandatory.
async function lockPoolPrice(poolId) {
  const pool = await BuyerDemandPool.findById(poolId).populate('listing');

  if (!pool) {
    throw new Error('Demand pool not found.');
  }

  if (pool.status === 'PRICE_LOCKED') {
    throw new Error('The price for this pool has already been locked.');
  }

  if (!['OPEN', 'READY_TO_LOCK'].includes(pool.status)) {
    throw new Error('This demand pool is not available for price locking.');
  }

  const now = new Date();
  const deadlineNotPassed =
    pool.deadline && new Date(pool.deadline) > now;

  // Only non-cancelled reservations are considered.
  const reservations = await BuyerReservation.find({
    demand_pool: pool._id,
    status: { $in: ['PENDING', 'CONFIRMED'] },
  });

  // Calculate total reserved quantity.
  const totalQuantityKg = reservations.reduce(
    (total, reservation) =>
      total + (Number(reservation.quantity_kg) || 0),
    0
  );

  // Count unique buyers, not reservation records.
  const uniqueBuyerIds = new Set(
    reservations
      .filter((reservation) => reservation.buyer)
      .map((reservation) => reservation.buyer.toString())
  );

  // Condition 1: At least 3 unique buyers.
  const minimumBuyersReached = uniqueBuyerIds.size >= 3;

  // Condition 2: No available crop quantity remains.
  const availableQuantityKg = Number(pool.listing?.available_kg);

  const stockFullyReserved =
    pool.listing != null &&
    Number.isFinite(availableQuantityKg) &&
    availableQuantityKg <= 0;

  // Either condition is sufficient.
  const customerOrStockThresholdReached =
    minimumBuyersReached || stockFullyReserved;

  // Every active reservation must agree to the target price.
  const targetPriceAgreed =
    reservations.length > 0 &&
    reservations.every(
      (reservation) =>
        Number(reservation.price_per_kg_bdt) ===
        Number(pool.target_price_bdt)
    );

  const conditions = {
    minimumBuyersReached,

    stockFullyReserved,

    customerOrStockThresholdReached,

    // Informational only: this is no longer a price-lock requirement.
    minimumQuantityReached:
      totalQuantityKg >= Number(pool.minimum_quantity_kg),

    targetPriceAgreed,

    farmerConfirmed:
      pool.farmer_confirmed === true,

    deadlineNotPassed: Boolean(deadlineNotPassed),
  };

  // The buyer/stock condition uses OR.
  // All remaining mandatory conditions use AND.
  const ready =
    customerOrStockThresholdReached &&
    targetPriceAgreed &&
    conditions.farmerConfirmed &&
    conditions.deadlineNotPassed;

  // Keep pool totals synchronized with reservation records.
  pool.total_quantity_kg = totalQuantityKg;
  pool.total_buyers = uniqueBuyerIds.size;

  if (!deadlineNotPassed) {
    pool.status = 'EXPIRED';
    await pool.save();

    return {
      success: false,
      message: 'The demand pool deadline has passed.',
      conditions,
      pool,
    };
  }

  if (!ready) {
    if (pool.status === 'READY_TO_LOCK') {
      pool.status = 'OPEN';
    }

    await pool.save();

    return {
      success: false,
      message:
        'Price cannot be locked. The buyer/stock condition, target-price agreement, or farmer confirmation is not satisfied.',
      conditions,
      pool,
    };
  }

  // Atomic status check prevents two requests from locking the same pool.
  const lockedPool = await BuyerDemandPool.findOneAndUpdate(
    {
      _id: pool._id,
      status: { $in: ['OPEN', 'READY_TO_LOCK'] },
      deadline: { $gt: new Date() },
      farmer_confirmed: true,
    },
    {
      $set: {
        status: 'PRICE_LOCKED',
        price_locked_at: new Date(),
        total_quantity_kg: totalQuantityKg,
        total_buyers: uniqueBuyerIds.size,
      },
    },
    { new: true }
  );

  if (!lockedPool) {
    throw new Error(
      'Pool status changed. Please check its current status.'
    );
  }

  return {
    success: true,
    message: 'Price successfully locked.',
    lockedPricePerKg: lockedPool.target_price_bdt,
    conditions,
    pool: lockedPool,
  };
}

module.exports = { lockPoolPrice };
