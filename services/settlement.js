const Listing = require('../models/CropListing');
const Reservation = require('../models/BuyerReservation');
const Audit = require('../models/AuctionBatchAudit');
const Order = require('../models/BuyerOrder');
const Pool = require('../models/BuyerDemandPool');
const { visibleListings } = require('./marketVisibility');

function check(ok, message, statusCode = 400) {
  if (!ok) throw Object.assign(new Error(message), { statusCode });
}
function totals(kg, rate, deductions = 0, charges = 0) {
  const gross = Math.round(kg * rate * 100);
  const fees = [deductions, charges].map((x) => {
    check(
      Number.isFinite(x) && x >= 0 && /^\d+(\.\d{1,2})?$/.test(String(x)),
      'Use non-negative amounts with up to two decimal places.',
    );
    return Math.round(x * 100);
  });
  const net = gross - fees[0] - fees[1];
  check(Number.isSafeInteger(gross) && gross > 0 && net >= 0, 'Fees cannot exceed the sale value.');
  return { gross: gross / 100, deductions, charges, payout: net / 100 };
}

// Resolve quantities, owners and prices from completed agreements on the server.
async function agreements() {
  const [listings, reservations, audits, orders] = await Promise.all([
    Listing.find().select('+initialBatch').populate('crop farmer').lean(),
    Reservation.find({ status: { $ne: 'CANCELLED' } })
      .populate('demand_pool')
      .lean(),
    Audit.find().lean(),
    Order.find().lean(),
  ]);
  const approved = (await visibleListings(listings)).filter((l) => l.hubReview === 'Approved');
  const result = [];
  function add(l, source, buyer, kg, rate) {
    if (l?.farmer && buyer && kg > 0 && rate > 0)
      result.push({
        source,
        listingId: l.listing_id, grade:l.grade,
        farmer: l.farmer._id,
        farmerName: l.farmer.name,
        buyer,
        crop: l.crop.name,
        kg,
        rate,
      });
  }
  for (const r of reservations) {
    if (r.demand_pool?.status !== 'PRICE_LOCKED' && (r.demand_pool || r.status !== 'CONFIRMED'))
      continue;
    add(
      approved.find((l) => String(l._id) === String(r.listing)),
      r.reservation_id,
      r.buyer,
      r.quantity_kg,
      r.price_per_kg_bdt,
    );
  }
  for (const audit of audits)
    for (const t of audit.trades) {
      add(
        approved.find((l) => l.listing_id === t.listing_id),
        audit.batch_id + '/' + t.trade_id,
        orders.find((o) => o.order_id === t.order_id)?.buyer,
        t.matched_kg,
        t.clearing_price_bdt,
      );
    }
  return result;
}

function freshness(l, locked, now = Date.now()) {
  const age = Math.floor((now - new Date(l.harvest_date)) / 86400000);
  const days = /tomato/i.test(l.crop.name)
    ? 5
    : /potato/i.test(l.crop.name)
      ? 21
      : { Grain: 90, Spice: 30, Fruit: 7, Vegetable: 5 }[l.crop.category] || 7;
  const left = days - age;
  const status =
    age < 0
      ? 'Upcoming'
      : left <= 0
        ? 'Reinspect'
        : left <= Math.ceil(days * 0.3)
          ? 'Urgent'
          : left <= days / 2
            ? 'Watch'
            : 'Fresh';
  const discount = status === 'Urgent' ? 20 : status === 'Watch' ? 10 : 0;
  const canOffer = !locked && l.hubReview === 'Approved' && discount > 0;
  return {
    listingId: l.listing_id,
    crop: l.crop.name,
    hub: l.hub.name,
    kg: l.available_kg,
    age,
    days,
    left,
    status,
    locked,
    review: l.hubReview,
    rate: l.asking_price_bdt,
    discount: canOffer ? discount : 0,
    suggested: canOffer ? Math.round(l.asking_price_bdt * (100 - discount)) / 100 : null,
  };
}
async function monitor() {
  const [rows, locks, bids] = await Promise.all([
    Listing.find({ available_kg: { $gt: 0 }, status: 'AVAILABLE' })
      .select('+initialBatch')
      .populate('crop hub')
      .lean(),
    Pool.distinct('listing', { status: 'PRICE_LOCKED' }),
    Order.find({ remaining_kg: { $gt: 0 }, status: { $in: ['VALIDATED', 'PARTIAL_FILL', 'UNMATCHED'] } })
      .populate('buyer')
      .lean(),
  ]);
  return (await visibleListings(rows))
    .map((l) => {
      const info = freshness(
        l,
        locks.some((id) => String(id) === String(l._id)),
      );
      if (info.suggested)
        info.buyers = bids
          .filter(
            (b) =>
              String(b.crop) === String(l.crop._id) &&
              b.grade === l.grade &&
              b.delivery_window === l.delivery_window &&
              (!b.preferred_origin_hub || String(b.preferred_origin_hub) === String(l.hub._id)) &&
              b.bid_price_bdt >= info.suggested,
          )
          .map((b) => b.buyer?.name + ' · ' + Math.min(b.remaining_kg, l.available_kg) + ' kg');
      return info;
    })
    .sort((a, b) => a.left - b.left);
}
module.exports = { check, totals, agreements, monitor, freshness };
