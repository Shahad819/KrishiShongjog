
const mongoose = require('mongoose');

const CropListing = require('../models/CropListing');
const BuyerDemandPool = require('../models/BuyerDemandPool');
const BuyerReservation = require('../models/BuyerReservation');
const Hub = require('../models/Hub');

// Business rule: at least 3 unique buyers OR zero available stock.
const REQUIRED_BUYERS = 3;

const ACTIVE_POOL_STATUSES = [
  'OPEN',
  'READY_TO_LOCK',
  'PRICE_LOCKED',
];

const { visibleListings } = require('../services/marketVisibility');

function availableStock(farmer) {
  return { farmer, status: 'AVAILABLE', available_kg: { $gt: 0 } };
}

exports.availableListings = async (req, res, next) => {
  try {
    const rows = await CropListing.find(availableStock(req.user._id))
      .select('listing_id crop grade available_kg asking_price_bdt +initialBatch')
      .populate('crop', 'name').sort({ createdAt: -1 }).lean();
    const used = await BuyerDemandPool.distinct('listing', {
      listing: { $in: rows.map(row => row._id) },
      status: { $in: ACTIVE_POOL_STATUSES },
    });
    const taken = new Set(used.map(String));
    const data = await visibleListings(rows.filter(row => !taken.has(String(row._id))));
    res.json({ data });
  } catch (err) {
    next(err);
  }
};

// Check whether a pool belongs to the authenticated farmer.
const farmerOwnsPool = async (pool, farmerId) => {
  if (!pool || !farmerId) return false;

  const listing = await CropListing.findOne({
    _id: pool.listing,
    farmer: farmerId,
  }).select('_id');

  return Boolean(listing);
};

// Create a demand pool for the authenticated farmer's own crop listing.
exports.createDemandPool = async (req, res, next) => {
  try {
    const {
      listingId,
      targetPriceBdt,
      deadline,
      minimumQuantityKg = 500,
      minimumBuyers = REQUIRED_BUYERS,
    } = req.body;

    const farmerId = req.user?._id;

    if (!farmerId || req.user.role !== 'FARMER') {
      return res.status(403).json({
        message: 'Only authenticated farmers can create demand pools.',
      });
    }

    if (
      !mongoose.isValidObjectId(listingId) ||
      !Number.isFinite(Number(targetPriceBdt)) ||
      Number(targetPriceBdt) <= 0 ||
      !deadline ||
      !Number.isFinite(Date.parse(deadline)) ||
      new Date(deadline) <= new Date() ||
      !Number.isFinite(Number(minimumQuantityKg)) ||
      Number(minimumQuantityKg) <= 0 ||
      !Number.isInteger(Number(minimumBuyers)) ||
      Number(minimumBuyers) < REQUIRED_BUYERS
    ) {
      return res.status(400).json({
        message: 'Provide a valid listing, target price, future deadline, positive minimum quantity, and minimum 3 buyers.',
      });
    }

    // The listing must belong to the authenticated farmer.
    const listing = await CropListing.findOne({
      _id: listingId,
      ...availableStock(farmerId),
    }).select('+initialBatch').lean();

    if (!listing || !(await visibleListings([listing])).length) {
      return res.status(404).json({
        message: 'Available crop listing not found under your account.',
      });
    }

    // Minimum quantity is informational.
    // It is intentionally NOT compared with available_kg.

    // A listing can have only one active pool at a time.
    const existingPool = await BuyerDemandPool.findOne({
      listing: listingId,
      status: { $in: ACTIVE_POOL_STATUSES },
    });

    if (existingPool) {
      return res.status(409).json({
        message: 'An active demand pool already exists for this listing.',
        pool: existingPool,
      });
    }

    const pool = await BuyerDemandPool.create({
      pool_id: `POOL-${new mongoose.Types.ObjectId().toString()}`,
      listing: listingId,
      target_price_bdt: Number(targetPriceBdt),
      minimum_quantity_kg: Number(minimumQuantityKg),
      minimum_buyers: REQUIRED_BUYERS,
      deadline: new Date(deadline),
    });

    return res.status(201).json({
      message: 'Demand pool created successfully.',
      pool,
    });
  } catch (error) {
    next(error);
  }
};

// Farmers see only their own pools.
// Buyers and admins can see all active pools.
exports.getDemandPools = async (req, res, next) => {
  try {
    const user = req.user;

    if (!user) {
      return res.status(401).json({
        message: 'Authentication required.',
      });
    }

    const query = {
      status: { $in: ACTIVE_POOL_STATUSES },
    };

    if (user.role === 'FARMER') {
      const farmerListingIds = await CropListing.find({
        farmer: user._id,
      }).distinct('_id');

      query.listing = { $in: farmerListingIds };
    } else if (!['BUYER', 'ADMIN'].includes(user.role)) {
      return res.status(403).json({
        message: 'You are not allowed to view demand pools.',
      });
    }

    const [pools, deliveryHubs] = await Promise.all([
      BuyerDemandPool.find(query)
      .populate({
        path: 'listing',
        populate: [
          { path: 'crop', select: 'name category' },
          { path: 'farmer', select: 'name district' },
          { path: 'hub', select: 'name' },
        ],
      })
      .sort({ createdAt: -1 }),
      Hub.find({ is_active: true }).select('hub_id name district address').sort({ name: 1 }).lean(),
    ]);

    return res.status(200).json({
      count: pools.length,
      pools,
      deliveryHubs,
    });
  } catch (error) {
    next(error);
  }
};

// Get one demand pool.
// Farmers can only access pools belonging to their own listings.
// Buyers can see only their own reservation information.
exports.getDemandPoolDetails = async (req, res, next) => {
  try {
    const { poolId } = req.params;
    const user = req.user;

    if (!mongoose.isValidObjectId(poolId)) {
      return res.status(400).json({
        message: 'Invalid demand pool ID.',
      });
    }

    const pool = await BuyerDemandPool.findById(poolId)
      .populate({
        path: 'listing',
        populate: [
          { path: 'crop', select: 'name category' },
          { path: 'farmer', select: 'name district' },
          { path: 'hub', select: 'name' },
        ],
      });

    if (!pool) {
      return res.status(404).json({
        message: 'Demand pool not found.',
      });
    }

    if (user.role === 'FARMER') {
      const ownsPool = await farmerOwnsPool(pool, user._id);

      if (!ownsPool) {
        return res.status(403).json({
          message: 'You can only access demand pools for your own listings.',
        });
      }
    } else if (!['BUYER', 'ADMIN'].includes(user.role)) {
      return res.status(403).json({
        message: 'You are not allowed to view this demand pool.',
      });
    }

    let reservationQuery = {
      demand_pool: pool._id,
      status: { $ne: 'CANCELLED' },
    };

    if (user.role === 'BUYER') {
      reservationQuery.buyer = user._id;
    }

    let reservationRequest = BuyerReservation.find(reservationQuery);

    if (user.role === 'ADMIN') {
      reservationRequest = reservationRequest.populate(
        'buyer',
        'name phone district'
      );
    } else {
      reservationRequest = reservationRequest.populate(
        'buyer',
        'name'
      );
    }

    const reservations = await reservationRequest.sort({
      createdAt: 1,
    });

    return res.status(200).json({
      pool,
      reservations,
    });
  } catch (error) {
    next(error);
  }
};

// Check pool readiness.
// Requirement: at least 3 unique buyers OR zero remaining stock.
// Farmer confirmation, target-price agreement, and deadline
// must also be satisfied.
exports.checkPoolReadiness = async (req, res, next) => {
  try {
    const { poolId } = req.params;
    const user = req.user;

    if (!mongoose.isValidObjectId(poolId)) {
      return res.status(400).json({
        message: 'Invalid demand pool ID.',
      });
    }

    const pool = await BuyerDemandPool.findById(poolId)
      .populate('listing');

    if (!pool) {
      return res.status(404).json({
        message: 'Demand pool not found.',
      });
    }

    // A farmer can check only their own pool.
    if (user.role === 'FARMER') {
      const ownsPool = await farmerOwnsPool(pool, user._id);

      if (!ownsPool) {
        return res.status(403).json({
          message: 'You can only check readiness for your own demand pools.',
        });
      }
    } else if (!['BUYER', 'ADMIN'].includes(user.role)) {
      return res.status(403).json({
        message: 'You are not allowed to check pool readiness.',
      });
    }

    const now = new Date();
    const deadlinePassed =
      !pool.deadline || new Date(pool.deadline) <= now;

    // Get actual active reservation records.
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

    // Count unique buyers.
    const uniqueBuyerIds = new Set(
      reservations
        .filter((reservation) => reservation.buyer)
        .map((reservation) => reservation.buyer.toString())
    );

    const actualBuyerCount = uniqueBuyerIds.size;

    // Requirement 1: At least 3 unique buyers.
    const minimumBuyersReached =
      actualBuyerCount >= REQUIRED_BUYERS;

    // Requirement 2: No crop quantity remains available.
    const availableQuantityKg = Number(
      pool.listing?.available_kg
    );

    const stockFullyReserved =
      pool.listing != null &&
      Number.isFinite(availableQuantityKg) &&
      availableQuantityKg <= 0;

    // Either condition is sufficient.
    const customerOrStockThresholdReached =
      minimumBuyersReached || stockFullyReserved;

    // All active reservations must agree with the target price.
    const targetPriceAgreed =
      reservations.length > 0 &&
      reservations.every(
        (reservation) =>
          Number(reservation.price_per_kg_bdt) ===
          Number(pool.target_price_bdt)
      );

    const farmerConfirmed =
      pool.farmer_confirmed === true;

    const deadlineNotPassed = !deadlinePassed;

    const poolStillOpen =
      pool.status === 'OPEN' ||
      pool.status === 'READY_TO_LOCK';

    // Informational only; does not block price locking.
    const minimumQuantityReached =
      totalQuantityKg >= Number(pool.minimum_quantity_kg);

    const conditions = {
      minimumBuyersReached,
      stockFullyReserved,
      customerOrStockThresholdReached,
      minimumQuantityReached,
      targetPriceAgreed,
      farmerConfirmed,
      deadlineNotPassed,
      poolStillOpen,
    };

    // Synchronize actual totals.
    pool.total_quantity_kg = totalQuantityKg;
    pool.total_buyers = actualBuyerCount;

    if (deadlinePassed && pool.status !== 'PRICE_LOCKED') {
      pool.status = 'EXPIRED';
      await pool.save();

      return res.status(200).json({
        message: 'The demand pool deadline has passed.',
        readyForPriceLock: false,
        conditions,
        availableQuantityKg,
        pool,
      });
    }

    const ready =
      customerOrStockThresholdReached &&
      targetPriceAgreed &&
      farmerConfirmed &&
      deadlineNotPassed &&
      poolStillOpen;

    if (ready && pool.status === 'OPEN') {
      pool.status = 'READY_TO_LOCK';
    } else if (!ready && pool.status === 'READY_TO_LOCK') {
      pool.status = 'OPEN';
    }

    await pool.save();

    return res.status(200).json({
      message: ready
        ? 'Pool meets the requirements for price locking.'
        : 'Some pool requirements are not yet satisfied.',
      readyForPriceLock: ready,
      conditions,
      actualBuyerCount,
      totalQuantityKg,
      availableQuantityKg,
      pool,
    });
  } catch (error) {
    next(error);
  }
};
