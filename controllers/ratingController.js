const User = require('../models/User');
const Order = require('../models/Order');
const BuyerOrder = require('../models/BuyerOrder');
const BuyerReservation = require('../models/BuyerReservation');
const CropListing = require('../models/CropListing');
const BuyerDemandPool = require('../models/BuyerDemandPool');
const AuctionBatchAudit = require('../models/AuctionBatchAudit');
const RatingReport = require('../models/RatingReport');
const { DeliveryBatch } = require('../models/DeliveryBatch');
const Counter = require('../models/Counter');

const clamp = (n, min = 0, max = 100) => Math.max(min, Math.min(max, Number(n) || 0));
const round = (n) => Number(Number(n).toFixed(2));
const id = (v) => String(v?._id || v || '');

function buyerScore({ orders, auctionKg, reservations, reports }) {
  const paidOrders = orders.filter(o => ['PAID', 'PARTIALLY_REFUNDED', 'REFUNDED'].includes(o.payment_status));
  const paymentRate = orders.length ? paidOrders.length / orders.length : 0;
  const deliveredPaid = paidOrders.filter(o => o.delivery_confirmed || o.deliveredAt).length;
  const deliveryRate = paidOrders.length ? deliveredPaid / paidOrders.length : 0;
  const paymentPoints = paymentRate * 30;
  const deliveryPoints = deliveryRate * 20;
  const auctionPoints = 25 * (1 - Math.exp(-Math.max(0, auctionKg) / 1500));
  const reservationPoints = 25 * (1 - Math.exp(-reservations / 5));
  const refundCount = orders.filter(o => Number(o.refunded_amount_bdt || 0) > 0).length;
  const penalty = refundCount * 8 + reports * 12;
  const score = clamp(60 + 0.4 * (paymentPoints + deliveryPoints + auctionPoints + reservationPoints) - penalty);
  return { score: round(score), stars: round(score / 20), factors: {
    paymentCompletion: round(paymentPoints), deliveryCompletion: round(deliveryPoints), matchedAuctionQuantityKg: round(auctionKg), confirmedReservations: reservations,
    refundOrders: refundCount, verifiedReports: reports, negativeAdjustment: round(penalty),
  }};
}

function farmerScore({ listingCount, demandPools, purchasedKg, refundOrders, reports }) {
  const listingPoints = 20 * (1 - Math.exp(-listingCount / 8));
  const poolPoints = 20 * (1 - Math.exp(-demandPools / 5));
  const purchasePoints = 60 * (1 - Math.exp(-Math.max(0, purchasedKg) / 2500));
  const penalty = refundOrders * 8 + reports * 12;
  const score = clamp(60 + 0.4 * (listingPoints + poolPoints + purchasePoints) - penalty);
  return { score: round(score), stars: round(score / 20), factors: {
    cropListings: listingCount, demandPools, purchasedQuantityKg: round(purchasedKg), refundOrders, verifiedReports: reports, negativeAdjustment: round(penalty),
  }};
}

async function calculateBuyerRatings(buyers) {
  const buyerIds = buyers.map(x => x._id);
  if (!buyerIds.length) return new Map();
  const [orders, auction, reservations, reports] = await Promise.all([
    Order.find({ buyer: { $in: buyerIds } }).select('buyer payment_status refunded_amount_bdt delivery_confirmed deliveredAt complaint').lean(),
    BuyerOrder.aggregate([{ $match: { buyer: { $in: buyerIds }, status: { $in: ['MATCHED', 'PARTIAL_FILL', 'RETAIL_ACCEPTED'] } } }, { $group: { _id: '$buyer', kg: { $sum: '$filled_kg' } } }]),
    BuyerReservation.aggregate([{ $match: { buyer: { $in: buyerIds }, status: 'CONFIRMED' } }, { $group: { _id: '$buyer', count: { $sum: 1 } } }]),
    RatingReport.aggregate([{ $match: { target_user: { $in: buyerIds }, target_role: 'BUYER', status: 'VERIFIED' } }, { $group: { _id: '$target_user', count: { $sum: 1 } } }]),
  ]);
  const byId = new Map();
  for (const buyer of buyers) {
    const key = id(buyer);
    byId.set(key, buyerScore({ orders: orders.filter(o => id(o.buyer) === key), auctionKg: auction.find(x => id(x._id) === key)?.kg || 0, reservations: reservations.find(x => id(x._id) === key)?.count || 0, reports: (reports.find(x => id(x._id) === key)?.count || 0) + orders.filter(o => id(o.buyer) === key && o.complaint?.recordedAt).length }));
  }
  return byId;
}

async function calculateFarmerRatings(farmers) {
  const farmerIds = farmers.map(x => x._id);
  if (!farmerIds.length) return new Map();
  const [listings, pools, orders, audits, reports, hubRejections, embeddedHubRejections, reservations] = await Promise.all([
    CropListing.aggregate([{ $match: { farmer: { $in: farmerIds } } }, { $group: { _id: '$farmer', count: { $sum: 1 } } }]),
    BuyerDemandPool.aggregate([{ $match: { status: { $in: ['OPEN', 'READY_TO_LOCK', 'PRICE_LOCKED'] } } }, { $lookup: { from: 'croplistings', localField: 'listing', foreignField: '_id', as: 'listing' } }, { $unwind: '$listing' }, { $match: { 'listing.farmer': { $in: farmerIds } } }, { $group: { _id: '$listing.farmer', count: { $sum: 1 } } }]),
    Order.find({ 'items.farmer': { $in: farmerIds }, payment_status: { $in: ['PAID', 'PARTIALLY_REFUNDED', 'REFUNDED'] } }).select('items farmer payment_status refunded_amount_bdt complaint').lean(),
    AuctionBatchAudit.find({ 'trades.listing_id': { $exists: true } }).select('trades.listing_id trades.matched_kg').lean(),
    RatingReport.aggregate([{ $match: { target_user: { $in: farmerIds }, target_role: 'FARMER', status: 'VERIFIED' } }, { $group: { _id: '$target_user', count: { $sum: 1 } } }]),
    DeliveryBatch.aggregate([{ $match: { farmer: { $in: farmerIds } } }, { $project: { farmer: 1, latestInspection: { $arrayElemAt: ['$inspections', -1] } } }, { $match: { 'latestInspection.decision': 'Rejected' } }, { $group: { _id: '$farmer', count: { $sum: 1 } } }]),
    CropListing.aggregate([{ $match: { farmer: { $in: farmerIds }, 'initialBatch._id': { $exists: true } } }, { $project: { farmer: 1, latestInspection: { $arrayElemAt: ['$initialBatch.inspections', -1] } } }, { $match: { 'latestInspection.decision': 'Rejected' } }, { $group: { _id: '$farmer', count: { $sum: 1 } } }]),
    BuyerReservation.aggregate([{ $match: { status: 'CONFIRMED' } }, { $lookup: { from: 'croplistings', localField: 'listing', foreignField: '_id', as: 'listing' } }, { $unwind: '$listing' }, { $match: { 'listing.farmer': { $in: farmerIds } } }, { $group: { _id: '$listing.farmer', kg: { $sum: '$quantity_kg' } } }]),
  ]);
  const listingById = new Map();
  const listingIds = [...new Set(audits.flatMap(a => a.trades.map(t => t.listing_id).filter(Boolean)))];
  if (listingIds.length) {
    const matchingListings = await CropListing.find({ listing_id: { $in: listingIds }, farmer: { $in: farmerIds } }).select('listing_id farmer').lean();
    matchingListings.forEach(l => listingById.set(l.listing_id, id(l.farmer)));
  }
  const auctionKgByFarmer = new Map();
  for (const audit of audits) for (const trade of audit.trades || []) {
    const farmerId = listingById.get(trade.listing_id);
    if (farmerId) auctionKgByFarmer.set(farmerId, (auctionKgByFarmer.get(farmerId) || 0) + Number(trade.matched_kg || 0));
  }
  const byId = new Map();
  for (const farmer of farmers) {
    const key = id(farmer);
    let purchasedKg = (auctionKgByFarmer.get(key) || 0) + (reservations.find(x => id(x._id) === key)?.kg || 0);
    let refundOrders = 0;
    for (const order of orders) {
      const farmerItems = (order.items || []).filter(item => id(item.farmer) === key);
      purchasedKg += farmerItems.reduce((sum, item) => sum + Number(item.quantity_kg || 0), 0);
      if (farmerItems.length && Number(order.refunded_amount_bdt || 0) > 0) refundOrders += 1;
    }
    byId.set(key, farmerScore({ listingCount: listings.find(x => id(x._id) === key)?.count || 0, demandPools: pools.find(x => id(x._id) === key)?.count || 0, purchasedKg, refundOrders, reports: (reports.find(x => id(x._id) === key)?.count || 0) + (hubRejections.find(x => id(x._id) === key)?.count || 0) + (embeddedHubRejections.find(x => id(x._id) === key)?.count || 0) + orders.filter(order => order.complaint?.recordedAt && (order.items || []).some(item => id(item.farmer) === key)).length }));
  }
  return byId;
}

exports.getRatings = async (req, res, next) => {
  try {
    const role = req.user.role;
    const targetRoles = role === 'FARMER' ? ['BUYER'] : role === 'BUYER' ? ['FARMER'] : role === 'ADMIN' ? ['BUYER', 'FARMER'] : [];
    if (!targetRoles.length) return res.status(403).json({ message: 'Ratings are not available for this role.' });
    const users = await User.find({ role: { $in: targetRoles } }).select('user_id name district role').sort({ name: 1 }).lean();
    const currentUser = await User.findById(req.user._id).select('user_id name district role').lean();
    const [buyerRatings, farmerRatings] = await Promise.all([calculateBuyerRatings(users.filter(u => u.role === 'BUYER')), calculateFarmerRatings(users.filter(u => u.role === 'FARMER'))]);
    const data = users.map(user => ({ ...user, rating: (user.role === 'BUYER' ? buyerRatings : farmerRatings).get(id(user)) || { score: 60, stars: 3, factors: {} }, ratingLabel: 'Data-based provisional score; updates as verified activity is recorded.' }));
    const ownMap = currentUser?.role === 'BUYER' ? await calculateBuyerRatings([currentUser]) : currentUser?.role === 'FARMER' ? await calculateFarmerRatings([currentUser]) : new Map();
    const ownRating = currentUser ? (ownMap.get(id(currentUser)) || { score: 60, stars: 3, factors: {} }) : null;
    res.json({ data, ownProfile: currentUser ? { ...currentUser, rating: ownRating } : null, weights: { buyer: { paymentCompletion: 30, deliveryCompletion: 20, matchedAuctionQuantity: 25, confirmedReservations: 25, refundPenalty: -8, verifiedReportPenalty: -12 }, farmer: { cropListings: 20, demandPools: 20, purchasedQuantity: 60, refundPenalty: -8, verifiedReportPenalty: -12 } } });
  } catch (err) { next(err); }
};

exports.createAdminReport = async (req, res, next) => {
  try {
    if (req.user.role !== 'ADMIN') return res.status(403).json({ message: 'Only administrators can add a rating report.' });
    const { targetUserId, description, reportType = 'HUB_REPORT', orderId = null } = req.body;
    const target = await User.findById(targetUserId).select('_id role');
    if (!target || !['FARMER', 'BUYER'].includes(target.role)) return res.status(400).json({ message: 'Choose a valid farmer or buyer.' });
    const clean = String(description || '').trim();
    if (clean.length < 8) return res.status(400).json({ message: 'Enter at least 8 characters describing the verified issue.' });
    let linkedOrder = null;
    if (orderId) {
      linkedOrder = await Order.findOne({ order_id: String(orderId).trim() }).select('_id buyer items.farmer').lean();
      if (!linkedOrder) return res.status(400).json({ message: 'The related retail order ID was not found. Leave it blank if there is no retail order reference.' });
      const isLinked = target.role === 'BUYER'
        ? id(linkedOrder.buyer) === id(target)
        : (linkedOrder.items || []).some(item => id(item.farmer) === id(target));
      if (!isLinked) return res.status(400).json({ message: 'The selected account is not part of that order.' });
    }
    const reportId = await Counter.getNextId('rating_report', 'RPT-');
    const report = await RatingReport.create({ report_id: reportId, target_user: target._id, target_role: target.role, report_type: ['HUB_REPORT', 'ADMIN_COMPLAINT'].includes(reportType) ? reportType : 'HUB_REPORT', order: linkedOrder?._id || null, description: clean, status: 'VERIFIED', created_by: req.user._id });
    res.status(201).json({ message: 'Verified report added. The rating will be recalculated.', report });
  } catch (err) { next(err); }
};

exports.getReports = async (req, res, next) => {
  try {
    if (req.user.role !== 'ADMIN') return res.status(403).json({ message: 'Only administrators can view rating reports.' });
    const reports = await RatingReport.find({}).populate('target_user', 'user_id name role').populate('created_by', 'name').sort({ createdAt: -1 }).limit(200).lean();
    res.json({ data: reports });
  } catch (err) { next(err); }
};
