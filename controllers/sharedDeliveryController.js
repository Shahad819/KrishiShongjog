const BuyerOrder = require('../models/BuyerOrder');
const BuyerReservation = require('../models/BuyerReservation');
const BuyerDemandPool = require('../models/BuyerDemandPool');
const CropListing = require('../models/CropListing');
const AuctionBatchAudit = require('../models/AuctionBatchAudit');
const Hub = require('../models/Hub');
const SharedDelivery = require('../models/SharedDelivery');
const { createDeliveryPlans } = require('../services/sharedDeliveryService');
const { getRetailPurchases } = require('../services/retailPurchases');
const { MockPaymentProvider } = require('../services/mockPaymentProvider');
const deliveryPaymentProvider = new MockPaymentProvider();

exports.getPlanningData = async (req, res, next) => {
  try {
    await SharedDelivery.updateMany(
      { status: 'SCHEDULED', scheduled_start_at: { $lte: new Date() } },
      [{ $set: { status: 'IN_TRANSIT', delivery_started_at: '$scheduled_start_at' } }],
      { updatePipeline: true },
    );
    const [orders, reservations, hubs, deliveries] = await Promise.all([
      BuyerOrder.find({
        status: { $in: ['MATCHED', 'PARTIAL_FILL', 'RETAIL_ACCEPTED'] },
      }).populate('buyer', 'name user_id').populate('crop', 'name crop_id')
        .populate('hub', 'name hub_id district address is_active')
        .populate('preferred_origin_hub', 'name hub_id is_active').sort({ createdAt: -1 }).lean(),
      BuyerReservation.find({ status: 'CONFIRMED' })
        .populate('buyer', 'name user_id')
        .populate({ path: 'listing', populate: [
          { path: 'crop', select: 'name crop_id' },
          { path: 'hub', select: 'name hub_id district address latitude longitude is_active' },
        ]})
        .populate('delivery_hub', 'name hub_id district address latitude longitude is_active')
        .sort({ createdAt: -1 }).lean(),
      Hub.find({ is_active: true }).select('hub_id name district address latitude longitude is_active').sort({ name: 1 }).lean(),
      SharedDelivery.find({ status: { $in: ['PLANNED', 'SCHEDULED', 'IN_TRANSIT'] } })
        .populate('origin_hub', 'name district').populate('destination_hub', 'name district')
        .populate('crop', 'name').sort({ createdAt: -1 }).lean(),
    ]);

    const planned = new Map();
    for (const delivery of deliveries) {
      for (const allocation of delivery.allocations || []) {
        const key = allocation.source_id ||
          (allocation.order ? `BO:${allocation.order}` : allocation.reservation ? `BR:${allocation.reservation}` : null);
        if (key) planned.set(key, (planned.get(key) || 0) + Number(allocation.quantity_kg || 0));
      }
    }

    const orderRows = orders.flatMap((order) => {
      if (!order.hub?.is_active) return [];
      const matchedQty = order.status === 'RETAIL_ACCEPTED'
        ? (Number(order.filled_kg) > 0 ? Number(order.filled_kg) : Number(order.remaining_kg))
        : Number(order.filled_kg);
      const source_id = `BO:${order._id}`;
      const available_kg = Number((matchedQty - (planned.get(source_id) || 0)).toFixed(3));
      if (available_kg <= 0) return [];
      return [{
        ...order, source_id, source_type: 'BUYER_ORDER', source_ref: order.order_id,
        available_kg, already_planned: false,
        delivery_origin: order.preferred_origin_hub || null,
        delivery_destination: order.hub,
      }];
    });

    const reservationRows = [];
    for (const reservation of reservations) {
      if (!reservation.listing?.hub?.is_active || !reservation.delivery_hub?.is_active) continue;
      if (reservation.demand_pool) {
        const pool = await BuyerDemandPool.findById(reservation.demand_pool).select('status farmer_confirmed target_price_bdt').lean();
        if (!pool || pool.status !== 'PRICE_LOCKED' || pool.farmer_confirmed !== true ||
            Number(pool.target_price_bdt) !== Number(reservation.price_per_kg_bdt)) continue;
      }
      const source_id = `BR:${reservation._id}`;
      const available_kg = Number((Number(reservation.quantity_kg) - (planned.get(source_id) || 0)).toFixed(3));
      if (available_kg <= 0) continue;
      const listing = reservation.listing;
      reservationRows.push({
        _id: reservation._id, source_id, source_type: 'BUYER_RESERVATION',
        source_ref: reservation.reservation_id, buyer: reservation.buyer,
        crop: listing.crop, grade: listing.grade,
        delivery_window: listing.delivery_window || 'WINDOW-2026-W1',
        status: reservation.demand_pool ? 'PRICE_LOCKED' : 'CONFIRMED',
        quantity_kg: reservation.quantity_kg, available_kg,
        hub: reservation.delivery_hub, delivery_origin: listing.hub,
        delivery_destination: reservation.delivery_hub,
        already_planned: false,
        reservation_id: reservation.reservation_id,
      });
    }

    const retailRows = (await getRetailPurchases()).flatMap(({ origin, destination, ...row }) => {
      const available_kg = Number((row.quantity_kg - (planned.get(row.source_id) || 0)).toFixed(3));
      if (available_kg <= 0) return [];
      return [{
        ...row, _id: row.source_id, status: 'PAID', available_kg, already_planned: false,
        hub: destination, delivery_origin: origin, delivery_destination: destination,
      }];
    });

    res.json({
      orders: [...retailRows, ...orderRows, ...reservationRows],
      hubs, deliveries,
      defaults: {
        truck_capacity_kg: Number(process.env.DELIVERY_TRUCK_CAPACITY_KG || 10000),
        base_cost_bdt: Number(process.env.DELIVERY_BASE_COST_BDT || 500),
        per_km_rate_bdt: Number(process.env.DELIVERY_PER_KM_RATE_BDT || 25),
      },
    });
  } catch (err) { next(err); }
};

exports.createPlan = async (req, res, next) => {
  try {
    const plans = await createDeliveryPlans({
      sourceIds: req.body.source_ids || req.body.order_ids,
      originHubId: req.body.origin_hub_id,
      truckCapacityKg: req.body.truck_capacity_kg ?? process.env.DELIVERY_TRUCK_CAPACITY_KG ?? 10000,
      baseCostBdt: req.body.base_cost_bdt ?? process.env.DELIVERY_BASE_COST_BDT ?? 500,
      perKmRateBdt: req.body.per_km_rate_bdt ?? process.env.DELIVERY_PER_KM_RATE_BDT ?? 25,
      userId: req.user._id,
    });
    const populated = await SharedDelivery.find({ _id: { $in: plans.map((p) => p._id) } })
      .populate('origin_hub', 'name district address latitude longitude')
      .populate('destination_hub', 'name district address latitude longitude')
      .populate('crop', 'name crop_id').lean();
    res.status(201).json({ message: `Created ${populated.length} shared truck delivery plan(s).`, deliveries: populated });
  } catch (err) {
    const clientError = /required|Select |must be|valid |found|inactive|Only |conflicts|already assigned|exceeds|at most|needs |not deliverable|no unplanned|does not match|until |not confirmed|duplicate/i.test(err.message);
    res.status(clientError ? 400 : 502).json({ message: err.message || 'Unable to create delivery plan.' });
  }
};


// Admin/HUB_MANAGER starts a planned truck delivery at an explicit local datetime.
exports.startDelivery = async (req, res, next) => {
  try {
    const { start_time } = req.body || {};
    const startedAt = new Date(start_time);
    if (!start_time || Number.isNaN(startedAt.getTime())) {
      return res.status(400).json({ message: 'Provide a valid delivery start date and time.' });
    }
    const delivery = await SharedDelivery.findOne({ delivery_id: req.params.deliveryId });
    if (!delivery) return res.status(404).json({ message: 'Delivery plan not found.' });
    if (!['PLANNED', 'SCHEDULED'].includes(delivery.status)) {
      return res.status(409).json({ message: 'Only a planned or scheduled delivery can be scheduled or started.' });
    }
    // ETA is distance-based: road distance divided by configurable average truck speed.
    // OSRM road distance is retained; this is an estimate, not live traffic/GPS tracking.
    const averageSpeedKmh = Math.max(5, Number(process.env.DELIVERY_AVERAGE_SPEED_KMH || 30));
    const estimatedDurationMinutes = Math.ceil((Number(delivery.distance_km) / averageSpeedKmh) * 60);
    const eta = new Date(startedAt.getTime() + estimatedDurationMinutes * 60000);
    const isFuture = startedAt.getTime() > Date.now() + 60 * 1000;
    delivery.status = isFuture ? 'SCHEDULED' : 'IN_TRANSIT';
    delivery.scheduled_start_at = isFuture ? startedAt : null;
    delivery.delivery_started_at = isFuture ? null : startedAt;
    delivery.estimated_duration_minutes = estimatedDurationMinutes;
    delivery.estimated_arrival_at = eta;
    delivery.started_by = req.user._id;
    await delivery.save();
    res.json({ message: isFuture ? 'Delivery scheduled. Buyer ETA calculated.' : 'Delivery started and buyer ETA calculated.', delivery, average_speed_kmh: averageSpeedKmh });
  } catch (err) { next(err); }
};

// Buyers can see only deliveries containing their own order/reservation allocation.
exports.getMyTracking = async (req, res, next) => {
  try {
    await SharedDelivery.updateMany(
      { status: 'SCHEDULED', scheduled_start_at: { $lte: new Date() } },
      [{ $set: { status: 'IN_TRANSIT', delivery_started_at: '$scheduled_start_at' } }],
      { updatePipeline: true },
    );
    const [buyerReservations, buyerOrders] = await Promise.all([
      BuyerReservation.find({ buyer: req.user._id }).select('_id').lean(),
      BuyerOrder.find({ buyer: req.user._id }).select('_id').lean(),
    ]);
    const reservationIds = buyerReservations.map((item) => item._id);
    const orderIds = buyerOrders.map((item) => item._id);
    const ownSourceIds = [
      ...orderIds.map((id) => `BO:${id}`),
      ...reservationIds.map((id) => `BR:${id}`),
    ];
    const deliveries = await SharedDelivery.find({ $or: [
      { 'allocations.buyer_user': req.user._id },
      ...(ownSourceIds.length ? [{ 'allocations.source_id': { $in: ownSourceIds } }] : []),
      ...(reservationIds.length ? [{ 'allocations.reservation': { $in: reservationIds } }] : []),
      ...(orderIds.length ? [{ 'allocations.order': { $in: orderIds } }] : []),
    ] })
      .populate('origin_hub', 'name district address latitude longitude')
      .populate('destination_hub', 'name district address latitude longitude')
      .populate('crop', 'name crop_id')
      .sort({ updatedAt: -1 }).lean();
    const reservationSet = new Set(reservationIds.map(String));
    const orderSet = new Set(orderIds.map(String));
    const own = deliveries.map((delivery) => ({
      ...delivery,
      allocations: (delivery.allocations || []).filter((a) =>
        String(a.buyer_user || '') === String(req.user._id) ||
        reservationSet.has(String(a.reservation || '')) ||
        orderSet.has(String(a.order || '')) ||
        ownSourceIds.includes(String(a.source_id || ''))
      ),
      remaining_minutes: delivery.estimated_arrival_at && ['IN_TRANSIT', 'SCHEDULED'].includes(delivery.status)
        ? Math.max(0, Math.ceil((new Date(delivery.estimated_arrival_at).getTime() - Date.now()) / 60000))
        : null,
    }));
    res.json({ deliveries: own });
  } catch (err) { next(err); }
};

// Farmers see only allocations sourced from their own crop listings. For auction
// orders, the audit's listing_id/order_id pairs identify the seller and matched kg.
exports.getFarmerTracking = async (req, res, next) => {
  try {
    await SharedDelivery.updateMany(
      { status: 'SCHEDULED', scheduled_start_at: { $lte: new Date() } },
      [{ $set: { status: 'IN_TRANSIT', delivery_started_at: '$scheduled_start_at' } }],
      { updatePipeline: true },
    );

    const listings = await CropListing.find({ farmer: req.user._id }).select('_id listing_id').lean();
    const listingIds = listings.map(item => item._id);
    const listingIdSet = new Set(listings.map(item => String(item.listing_id)));
    if (!listingIds.length) return res.json({ deliveries: [] });

    const reservations = await BuyerReservation.find({ listing: { $in: listingIds } }).select('_id reservation_id').lean();
    const reservationIds = reservations.map(item => item._id);
    const reservationSet = new Set(reservationIds.map(String));

    const audits = await AuctionBatchAudit.find({ 'trades.listing_id': { $in: [...listingIdSet] } }).select('trades').lean();
    const farmerMatchedKgByOrder = new Map();
    for (const audit of audits) {
      for (const trade of audit.trades || []) {
        if (!listingIdSet.has(String(trade.listing_id)) || !trade.order_id) continue;
        const key = String(trade.order_id);
        farmerMatchedKgByOrder.set(key, Number(((farmerMatchedKgByOrder.get(key) || 0) + Number(trade.matched_kg || 0)).toFixed(3)));
      }
    }
    const ownOrderIds = [...farmerMatchedKgByOrder.keys()];
    if (!reservationIds.length && !ownOrderIds.length) return res.json({ deliveries: [] });
    const deliveries = await SharedDelivery.find({ $or: [
      ...(reservationIds.length ? [{ 'allocations.reservation': { $in: reservationIds } }] : []),
      ...(ownOrderIds.length ? [{ 'allocations.order_id': { $in: ownOrderIds } }] : []),
    ] })
      .populate('origin_hub', 'name district address latitude longitude')
      .populate('destination_hub', 'name district address latitude longitude')
      .populate('crop', 'name crop_id')
      .sort({ updatedAt: -1 }).lean();

    const ownDeliveries = [];
    for (const delivery of deliveries) {
      const ownAllocations = [];
      for (const allocation of delivery.allocations || []) {
        const reservationKey = String(allocation.reservation || '');
        if (reservationKey && reservationSet.has(reservationKey)) {
          ownAllocations.push({
            ...allocation,
            farmer_quantity_kg: Number(allocation.quantity_kg || 0),
            farmer_delivery_charge_bdt: Number(allocation.allocated_cost_bdt || 0),
            charge_basis: 'Your confirmed reservation quantity',
          });
          continue;
        }
        const farmerMatchedKg = farmerMatchedKgByOrder.get(String(allocation.order_id || '')) || 0;
        if (farmerMatchedKg > 0) {
          const allocationKg = Number(allocation.quantity_kg || 0);
          const charge = allocationKg > 0
            ? Number((Number(allocation.allocated_cost_bdt || 0) * farmerMatchedKg / allocationKg).toFixed(2))
            : 0;
          ownAllocations.push({
            ...allocation,
            farmer_quantity_kg: farmerMatchedKg,
            farmer_delivery_charge_bdt: charge,
            charge_basis: 'Your matched auction quantity',
          });
        }
      }
      if (!ownAllocations.length) continue;
      ownDeliveries.push({
        ...delivery,
        allocations: ownAllocations,
        farmer_total_quantity_kg: Number(ownAllocations.reduce((sum, item) => sum + Number(item.farmer_quantity_kg || 0), 0).toFixed(3)),
        farmer_total_delivery_charge_bdt: Number(ownAllocations.reduce((sum, item) => sum + Number(item.farmer_delivery_charge_bdt || 0), 0).toFixed(2)),
        remaining_minutes: delivery.estimated_arrival_at && ['IN_TRANSIT', 'SCHEDULED'].includes(delivery.status)
          ? Math.max(0, Math.ceil((new Date(delivery.estimated_arrival_at).getTime() - Date.now()) / 60000))
          : null,
      });
    }
    res.json({ deliveries: ownDeliveries });
  } catch (err) { next(err); }
};



// Buyer pays their weight-based transport allocation separately after the
// administrator creates the shared delivery plan.
exports.payDeliveryCharge = async (req, res, next) => {
  try {
    const { method, wallet_number, simulate_outcome } = req.body || {};
    const normalizedMethod = String(method || '').toUpperCase();
    if (!['BKASH', 'NAGAD'].includes(normalizedMethod)) {
      return res.status(400).json({ message: 'Choose BKASH or NAGAD.' });
    }
    const delivery = await SharedDelivery.findOne({ delivery_id: req.params.deliveryId });
    if (!delivery) return res.status(404).json({ message: 'Delivery plan not found.' });

    const ownedAllocations = [];
    for (const item of delivery.allocations) {
      let owned = String(item.buyer_user || '') === String(req.user._id);
      if (!owned && !item.buyer_user) {
        const [reservation, order] = await Promise.all([
          item.reservation ? BuyerReservation.findOne({ _id: item.reservation, buyer: req.user._id }).select('_id').lean() : null,
          item.order ? BuyerOrder.findOne({ _id: item.order, buyer: req.user._id }).select('_id').lean() : null,
        ]);
        owned = Boolean(reservation || order);
      }
      if (owned) ownedAllocations.push(item);
    }
    if (!ownedAllocations.length) {
      return res.status(403).json({ message: 'This delivery charge does not belong to your account.' });
    }
    const dueAllocations = ownedAllocations.filter(item => item.delivery_payment_status !== 'PAID');
    if (!dueAllocations.length) {
      return res.status(409).json({ message: 'Your delivery charge has already been paid.' });
    }
    const amount = Number(dueAllocations.reduce((sum, item) => sum + Number(item.allocated_cost_bdt || 0), 0).toFixed(2));
    if (amount <= 0) return res.status(400).json({ message: 'There is no delivery charge to pay.' });

    const result = deliveryPaymentProvider.charge({
      method: normalizedMethod, walletNumber: wallet_number, amountBdt: amount,
      orderId: `${delivery.delivery_id}-TRANSPORT`, simulateOutcome: simulate_outcome || 'SUCCESS',
    });
    for (const allocation of dueAllocations) {
      allocation.delivery_payment_status = result.status === 'SUCCESS' ? 'PAID' : 'FAILED';
      allocation.delivery_payment_method = normalizedMethod;
      allocation.delivery_payment_ref = result.providerRef || '';
      allocation.delivery_paid_at = result.status === 'SUCCESS' ? new Date() : null;
    }
    await delivery.save();
    return res.status(result.status === 'SUCCESS' ? 200 : 402).json({
      message: result.message, payment_status: result.status === 'SUCCESS' ? 'PAID' : 'FAILED',
      amount_bdt: amount, provider_ref: result.providerRef,
    });
  } catch (err) { next(err); }
};
