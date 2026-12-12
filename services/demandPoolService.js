const mongoose = require('mongoose');
const DemandPool = require('../models/DemandPool');
const BuyerReservation = require('../models/BuyerReservation');
const CropListing = require('../models/CropListing');
const User = require('../models/User');

const makeId = (prefix) => `${prefix}-${Date.now()}-${Math.floor(Math.random() * 100000)}`;

async function createPool(input) {
  const { cropId, buyerId, requestedQuantityKg, targetPricePerKg, requiredGrade, requiredHubId, minimumBuyers,
    harvestDate, deliveryLocation, joinDeadline } = input;

  const buyer = await User.findById(buyerId);
  if (!buyer || buyer.role !== 'BUYER') throw new Error('Only a registered BUYER can create a demand pool.');
  if (!mongoose.isValidObjectId(cropId)) throw new Error('Invalid crop selection.');
  if (!Number.isFinite(requestedQuantityKg) || requestedQuantityKg <= 0) throw new Error('Required quantity must be greater than zero.');
  if (!Number.isFinite(targetPricePerKg) || targetPricePerKg <= 0) throw new Error('Target price must be greater than zero.');
  if (!['A', 'B', 'C'].includes(requiredGrade)) throw new Error('Select a valid required crop grade (A, B or C).');
  if (requiredHubId && !mongoose.isValidObjectId(requiredHubId)) throw new Error('Invalid required delivery hub.');
  if (!Number.isInteger(minimumBuyers) || minimumBuyers < 2) throw new Error('Minimum buyers must be at least 2.');
  const harvest = new Date(harvestDate);
  const deadline = new Date(joinDeadline);
  const now = new Date();
  if (Number.isNaN(harvest.getTime()) || harvest <= now) throw new Error('Harvest date must be a valid future date.');
  if (Number.isNaN(deadline.getTime()) || deadline <= now || deadline >= harvest) throw new Error('Join deadline must be in the future and before the harvest date.');
  if (!deliveryLocation || !deliveryLocation.trim()) throw new Error('Delivery location is required.');

  return DemandPool.create({
    pool_id: makeId('POOL'), crop: cropId, created_by: buyerId,
    requested_quantity_kg: requestedQuantityKg, target_price_per_kg: targetPricePerKg,
    required_grade: requiredGrade, required_hub: requiredHubId || null,
    minimum_buyers: minimumBuyers, harvest_date: harvest,
    delivery_location: deliveryLocation.trim(), join_deadline: deadline
  });
}

async function refreshPoolTotals(poolId) {
  const reservations = await BuyerReservation.find({ demand_pool: poolId, status: 'CONFIRMED' });
  const committed = reservations.reduce((sum, r) => sum + r.reserved_quantity_kg, 0);
  const buyers = new Set(reservations.map(r => String(r.buyer))).size;
  return DemandPool.findByIdAndUpdate(poolId, {
    committed_quantity_kg: committed, distinct_buyers: buyers
  }, { new: true });
}

async function reserve(poolId, input) {
  const { buyerId, harvestListingId, quantityKg, agreedPricePerKg } = input;
  if (![poolId, buyerId, harvestListingId].every(mongoose.isValidObjectId)) throw new Error('Invalid pool, buyer or harvest ID.');
  if (!Number.isFinite(quantityKg) || quantityKg <= 0) throw new Error('Reservation quantity must be greater than zero.');
  const buyer = await User.findById(buyerId);
  if (!buyer || buyer.role !== 'BUYER') throw new Error('Only a registered BUYER can join a demand pool.');

  const pool = await DemandPool.findById(poolId);
  if (!pool) throw new Error('Demand pool not found.');
  if (pool.status !== 'OPEN') throw new Error('This demand pool is not open for reservations.');
  const now = new Date();
  if (pool.join_deadline <= now) {
    pool.status = 'EXPIRED'; await pool.save();
    throw new Error('The demand pool joining deadline has passed.');
  }
  if (pool.harvest_date <= now) throw new Error('Harvest date has passed.');
  if (Number(agreedPricePerKg) !== pool.target_price_per_kg) {
    throw new Error(`Price agreement must exactly match the pool target price of ৳${pool.target_price_per_kg}/kg.`);
  }
  const existing = await BuyerReservation.findOne({ demand_pool: poolId, buyer: buyerId, status: 'CONFIRMED' });
  if (existing) throw new Error('This buyer has already joined this pool. One active reservation per buyer is allowed.');

  const listing = await CropListing.findById(harvestListingId).populate('crop').populate('hub');
  if (!listing || listing.status !== 'AVAILABLE') throw new Error('Selected expected harvest is unavailable.');
  if (String(listing.crop?._id || listing.crop) !== String(pool.crop)) throw new Error('Selected harvest crop does not match this demand pool.');
  if (listing.grade !== pool.required_grade) throw new Error(`Only Grade ${pool.required_grade} harvests are accepted by this pool.`);
  if (Number(listing.asking_price_bdt) !== Number(pool.target_price_per_kg)) throw new Error(`Harvest asking price must be exactly ৳${pool.target_price_per_kg}/kg.`);
  if (pool.required_hub && String(listing.hub?._id || listing.hub) !== String(pool.required_hub)) throw new Error('Selected harvest must come from the required collection hub.');
  if (new Date(listing.harvest_date).toDateString() !== new Date(pool.harvest_date).toDateString()) {
    throw new Error('Selected harvest date does not match the demand pool harvest date.');
  }
  if (listing.available_kg < quantityKg) throw new Error(`Only ${listing.available_kg} kg is currently available from this harvest.`);

  // Atomic decrement prevents two buyers reserving the same remaining stock.
  const updatedListing = await CropListing.findOneAndUpdate(
    { _id: harvestListingId, status: 'AVAILABLE', available_kg: { $gte: quantityKg } },
    { $inc: { available_kg: -quantityKg } }, { new: true }
  );
  if (!updatedListing) throw new Error('Harvest quantity changed. Refresh and try again.');

  try {
    const reservation = await BuyerReservation.create({
      reservation_id: makeId('RSV'), demand_pool: poolId,
      harvest_listing: harvestListingId, buyer: buyerId,
      reserved_quantity_kg: quantityKg, agreed_price_per_kg: Number(agreedPricePerKg)
    });
    const updatedPool = await refreshPoolTotals(poolId);
    return { reservation, pool: updatedPool };
  } catch (err) {
    await CropListing.updateOne({ _id: harvestListingId }, { $inc: { available_kg: quantityKg } });
    throw err;
  }
}


async function getLockReadiness(poolId) {
  const pool = await DemandPool.findById(poolId).populate(
    'crop created_by required_hub'
  );

  if (!pool) throw new Error('Demand pool not found.');

  const reservations = await BuyerReservation.find({
    demand_pool: poolId,
    status: 'CONFIRMED',
  })
    .populate('buyer')
    .populate({
      path: 'harvest_listing',
      populate: { path: 'hub' },
    });

  const committed = reservations.reduce(
    (sum, r) => sum + r.reserved_quantity_kg,
    0
  );

  const buyerCount = new Set(
    reservations.map((r) => String(r.buyer?._id || r.buyer))
  ).size;

  // Calculate remaining stock across the distinct harvest listings
  // participating in this pool.
  const uniqueListings = new Map();

  reservations.forEach((reservation) => {
    const listing = reservation.harvest_listing;

    if (listing?._id) {
      uniqueListings.set(String(listing._id), listing);
    }
  });

  const remainingAvailableKg = [...uniqueListings.values()].reduce(
    (sum, listing) => sum + Math.max(0, Number(listing.available_kg) || 0),
    0
  );

  const stockFullyReserved =
    uniqueListings.size > 0 && remainingAvailableKg <= 0;

  // NEW RULE: 3 unique buyers OR all participating harvest stock is reserved.
  const customerOrStockThresholdReached =
    buyerCount >= 3 || stockFullyReserved;

  const allAgreed =
    reservations.length > 0 &&
    reservations.every(
      (r) => Number(r.agreed_price_per_kg) === Number(pool.target_price_per_kg)
    );

  const harvestFuture = new Date(pool.harvest_date) > new Date();
  const deadlineOpen = new Date(pool.join_deadline) > new Date();

  const checks = [
    {
      key: 'customerOrStock',
      label: 'At least 3 customers joined OR available quantity is 0 kg',
      met: customerOrStockThresholdReached,
      current: `${buyerCount} customers; ${remainingAvailableKg} kg remaining`,
    },
    {
      key: 'grade',
      label: `All reserved harvests are Grade ${pool.required_grade}`,
      met:
        reservations.length > 0 &&
        reservations.every(
          (r) => r.harvest_listing?.grade === pool.required_grade
        ),
      current: reservations.length
        ? `${reservations.filter(
            (r) => r.harvest_listing?.grade === pool.required_grade
          ).length}/${reservations.length} reservations match`
        : 'No confirmed reservations',
    },
    {
      key: 'price',
      label: `All harvests match ৳${pool.target_price_per_kg}/kg`,
      met:
        reservations.length > 0 &&
        reservations.every(
          (r) =>
            Number(r.harvest_listing?.asking_price_bdt) ===
              Number(pool.target_price_per_kg) &&
            Number(r.agreed_price_per_kg) ===
              Number(pool.target_price_per_kg)
        ) &&
        allAgreed,
      current: reservations.length
        ? `${reservations.filter(
            (r) =>
              Number(r.harvest_listing?.asking_price_bdt) ===
              Number(pool.target_price_per_kg)
          ).length}/${reservations.length} listings match`
        : 'No confirmed reservations',
    },
    {
      key: 'hub',
      label: 'All harvests use the required delivery hub',
      met:
        !pool.required_hub ||
        (reservations.length > 0 &&
          reservations.every(
            (r) =>
              String(
                r.harvest_listing?.hub?._id ||
                  r.harvest_listing?.hub
              ) === String(pool.required_hub)
          )),
      current: pool.required_hub
        ? 'Required hub selected'
        : 'Any hub accepted',
    },
    {
      key: 'harvest',
      label: 'All reserved harvests match the required harvest date',
      met:
        harvestFuture &&
        reservations.length > 0 &&
        reservations.every(
          (r) =>
            new Date(r.harvest_listing?.harvest_date).toDateString() ===
            new Date(pool.harvest_date).toDateString()
        ),
      current: new Date(pool.harvest_date).toLocaleDateString(),
    },
    {
      key: 'deadline',
      label: 'Pool joining deadline is still open',
      met: deadlineOpen,
      current: new Date(pool.join_deadline).toLocaleDateString(),
    },
  ];

  return {
    pool,
    reservations,
    checks,
    buyerCount,
    remainingAvailableKg,
    stockFullyReserved,
    customerOrStockThresholdReached,
    canLock: pool.status === 'OPEN' && checks.every((c) => c.met),
  };
}


async function lockPrice(poolId) {
  const readiness = await getLockReadiness(poolId);
  if (!readiness.canLock) {
    const unmet = readiness.checks.filter(c => !c.met).map(c => c.label);
    throw new Error(`Price cannot be locked yet. Unmet conditions: ${unmet.join('; ')}.`);
  }
  const pool = await DemandPool.findOneAndUpdate(
    { _id: poolId, status: 'OPEN' },
    { $set: { status: 'PRICE_LOCKED', locked_price_per_kg: readiness.pool.target_price_per_kg, price_locked_at: new Date() } },
    { new: true }
  );
  if (!pool) throw new Error('Pool status changed. Refresh before trying again.');
  await BuyerReservation.updateMany(
    { demand_pool: poolId, status: 'CONFIRMED' },
    { $set: { locked_price_per_kg: pool.locked_price_per_kg } }
  );
  return pool;
}

async function listPools(filter = {}) {
  const query = {};
  if (filter.status) query.status = filter.status;
  if (filter.mine) query.created_by = filter.mine;
  return DemandPool.find(query).populate('crop created_by required_hub').sort({ createdAt: -1 });
}

async function listBuyerReservations(buyerId) {
  if (!mongoose.isValidObjectId(buyerId)) throw new Error('Select a valid buyer account.');
  const buyer = await User.findById(buyerId);
  if (!buyer || buyer.role !== 'BUYER') throw new Error('Selected account is not a BUYER.');
  return BuyerReservation.find({ buyer: buyerId }).populate({ path: 'demand_pool', populate: { path: 'crop' } }).populate({ path: 'harvest_listing', populate: { path: 'crop farmer' } }).sort({ createdAt: -1 });
}

async function listBuyers() {
  return User.find({ role: 'BUYER' }).select('name user_id district').sort({ name: 1 }).lean();
}

async function listReservations(poolId) {
  return BuyerReservation.find({ demand_pool: poolId }).populate('buyer harvest_listing').sort({ createdAt: 1 });
}

module.exports = { createPool, reserve, getLockReadiness, lockPrice, listPools, listReservations, listBuyers, listBuyerReservations };
