const mongoose = require('mongoose');
const BuyerOrder = require('../models/BuyerOrder');
const BuyerReservation = require('../models/BuyerReservation');
const BuyerDemandPool = require('../models/BuyerDemandPool');
const CropListing = require('../models/CropListing');
const Hub = require('../models/Hub');
const SharedDelivery = require('../models/SharedDelivery');
const { getDrivingRoute } = require('./osrmService');
const { getRetailPurchases } = require('./retailPurchases');

const roundMoney = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const ref = (value) => String(value?._id || value);

function groupKey(item) {
  // Shared delivery is route-based: separate buyer purchases can share one truck
  // whenever they use the same active origin and destination hubs. Their own
  // crop, grade and delivery-window values remain on each allocation row.
  return [ref(item.origin), ref(item.destination)].join('|');
}

async function getAlreadyPlannedQuantities() {
  const active = await SharedDelivery.find({ status: { $in: ['PLANNED', 'SCHEDULED', 'IN_TRANSIT'] } }).select('allocations').lean();
  const quantities = new Map();
  for (const delivery of active) {
    for (const allocation of delivery.allocations || []) {
      const key = allocation.source_id ||
        (allocation.order ? `BO:${allocation.order}` : allocation.reservation ? `BR:${allocation.reservation}` : null);
      if (key) quantities.set(key, (quantities.get(key) || 0) + Number(allocation.quantity_kg || 0));
    }
  }
  return quantities;
}

async function resolveSources(sourceIds, selectedOriginId) {
  const orderIds = [];
  const reservationIds = [];
  const retailIds = [];
  for (const raw of sourceIds) {
    const value = String(raw);
    if (value.startsWith('RO:')) retailIds.push(value);
    else if (value.startsWith('BO:') && mongoose.isValidObjectId(value.slice(3))) orderIds.push(value.slice(3));
    else if (value.startsWith('BR:') && mongoose.isValidObjectId(value.slice(3))) reservationIds.push(value.slice(3));
    else if (mongoose.isValidObjectId(value)) orderIds.push(value); // Legacy UI payload: BuyerOrder ids.
    else throw new Error(`Invalid delivery source "${value}".`);
  }

  const [orders, reservations, planned] = await Promise.all([
    orderIds.length
      ? BuyerOrder.find({ _id: { $in: orderIds } })
          .populate('buyer', 'name').populate('crop', 'name').populate('hub')
          .populate('preferred_origin_hub')
      : [],
    reservationIds.length
      ? BuyerReservation.find({ _id: { $in: reservationIds } })
          .populate('buyer', 'name').populate({
            path: 'listing',
            populate: [{ path: 'crop', select: 'name' }, { path: 'hub' }],
          }).populate('delivery_hub')
      : [],
    getAlreadyPlannedQuantities(),
  ]);

  if (orders.length !== new Set(orderIds).size) throw new Error('One or more selected auction orders do not exist.');
  if (reservations.length !== new Set(reservationIds).size) throw new Error('One or more selected reservations do not exist.');

  const result = [];
  for (const order of orders) {
    if (!['MATCHED', 'PARTIAL_FILL', 'RETAIL_ACCEPTED'].includes(order.status)) {
      throw new Error(`Order ${order.order_id} is not deliverable. Only matched auction trades or accepted retail orders can be planned.`);
    }
    const grossQty = order.status === 'RETAIL_ACCEPTED'
      ? (Number(order.filled_kg) > 0 ? Number(order.filled_kg) : Number(order.remaining_kg))
      : Number(order.filled_kg);
    const sourceId = `BO:${order._id}`;
    const qty = Number((grossQty - (planned.get(sourceId) || 0)).toFixed(3));
    if (qty <= 0) throw new Error(`Order ${order.order_id} has no unplanned matched quantity.`);
    if (!order.hub) throw new Error(`Order ${order.order_id} has no destination hub.`);
    if (order.preferred_origin_hub && selectedOriginId && ref(order.preferred_origin_hub) !== String(selectedOriginId)) {
      throw new Error(`Selected origin hub conflicts with order ${order.order_id}'s preferred origin.`);
    }
    result.push({
      source_type: 'BUYER_ORDER', source_id: sourceId, source_doc: order,
      source_ref: order.order_id, buyer: order.buyer, crop: order.crop,
      origin: order.preferred_origin_hub || null, destination: order.hub,
      grade: order.grade, delivery_window: order.delivery_window,
      quantity_kg: qty,
    });
  }

  for (const reservation of reservations) {
    if (reservation.status !== 'CONFIRMED') {
      throw new Error(`Reservation ${reservation.reservation_id} is not confirmed yet.`);
    }
    if (reservation.demand_pool) {
      const pool = await BuyerDemandPool.findById(reservation.demand_pool).select('status farmer_confirmed target_price_bdt');
      if (!pool || pool.status !== 'PRICE_LOCKED' || pool.farmer_confirmed !== true) {
        throw new Error(`Demand-pool reservation ${reservation.reservation_id} is not eligible until farmer confirmation and price lock.`);
      }
      if (Number(reservation.price_per_kg_bdt) !== Number(pool.target_price_bdt)) {
        throw new Error(`Reservation ${reservation.reservation_id} does not match its locked pool price.`);
      }
    }
    const listing = reservation.listing;
    if (!listing || !listing.hub || !reservation.delivery_hub) {
      throw new Error(`Reservation ${reservation.reservation_id} needs an origin collection hub and a selected delivery destination hub.`);
    }
    const sourceId = `BR:${reservation._id}`;
    const qty = Number((Number(reservation.quantity_kg) - (planned.get(sourceId) || 0)).toFixed(3));
    if (qty <= 0) throw new Error(`Reservation ${reservation.reservation_id} has no unplanned quantity.`);
    result.push({
      source_type: 'BUYER_RESERVATION', source_id: sourceId, source_doc: reservation,
      source_ref: reservation.reservation_id, buyer: reservation.buyer,
      crop: listing.crop, origin: listing.hub, destination: reservation.delivery_hub,
      grade: listing.grade, delivery_window: listing.delivery_window || 'WINDOW-2026-W1',
      quantity_kg: qty,
    });
  }

  if (retailIds.length) {
    const purchases = new Map((await getRetailPurchases()).map((row) => [row.source_id, row]));
    for (const id of retailIds) {
      const row = purchases.get(id);
      if (!row) throw new Error('A selected cart purchase is not deliverable. Refresh the planning data.');
      const qty = Number((row.quantity_kg - (planned.get(id) || 0)).toFixed(3));
      if (qty <= 0) throw new Error(`Purchase ${row.source_ref} has no unplanned quantity.`);
      result.push({ ...row, source_doc: null, quantity_kg: qty });
    }
  }

  return result;
}

/** Plan shared trucks for real deliverable purchase quantities from auction orders and confirmed reservations. */
async function createDeliveryPlans({ orderIds, sourceIds, originHubId, truckCapacityKg, baseCostBdt, perKmRateBdt, userId }) {
  const selectedIds = sourceIds || orderIds;
  if (!Array.isArray(selectedIds) || selectedIds.length < 1) throw new Error('Select at least one eligible purchase.');
  if (selectedIds.length > 100) throw new Error('A single planning request can contain at most 100 purchases.');
  if (new Set(selectedIds.map(String)).size !== selectedIds.length) throw new Error('Duplicate purchase selections are not allowed.');

  if (originHubId && !mongoose.isValidObjectId(originHubId)) throw new Error('Choose a valid origin hub.');
  const capacity = Number(truckCapacityKg);
  const baseCost = Number(baseCostBdt);
  const rate = Number(perKmRateBdt);
  if (!Number.isFinite(capacity) || capacity <= 0) throw new Error('Truck capacity must be greater than zero.');
  if (!Number.isFinite(baseCost) || baseCost < 0 || !Number.isFinite(rate) || rate < 0) {
    throw new Error('Base cost and per-kilometre rate must be valid non-negative amounts.');
  }

  const sources = await resolveSources(selectedIds, originHubId);
  const groups = new Map();
  for (const item of sources) {
    if (!item.origin) item.origin = await Hub.findOne({ _id: originHubId, is_active: true });
    if (!item.origin || !item.origin.is_active) throw new Error('A selected purchase has no valid active origin hub.');
    if (!item.destination?.is_active) throw new Error(`Destination hub for ${item.source_ref} is missing or inactive.`);
    if (!item.crop) throw new Error(`Crop information for ${item.source_ref} is missing.`);
    if (item.quantity_kg > capacity) throw new Error(`Purchase ${item.source_ref} exceeds truck capacity. Increase capacity or split the purchase first.`);
    const key = groupKey(item);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }

  const created = [];
  for (const groupItems of groups.values()) {
    const first = groupItems[0];
    const route = await getDrivingRoute(first.origin, first.destination);
    const sorted = groupItems.sort((a, b) => b.quantity_kg - a.quantity_kg);
    const chunks = [];
    let current = [], currentKg = 0;
    for (const item of sorted) {
      if (current.length && currentKg + item.quantity_kg > capacity) {
        chunks.push(current); current = []; currentKg = 0;
      }
      current.push(item); currentKg += item.quantity_kg;
    }
    if (current.length) chunks.push(current);

    for (const chunk of chunks) {
      const totalKg = chunk.reduce((sum, item) => sum + item.quantity_kg, 0);
      const totalCost = roundMoney(baseCost + route.distance_km * rate);
      // Split the truck charge in direct proportion to each purchase's kg.
      // The final allocation absorbs rounding cents so allocations sum exactly to totalCost.
      let allocatedSoFar = 0;
      const allocations = chunk.map((item, index) => {
        const amount = index === chunk.length - 1
          ? roundMoney(totalCost - allocatedSoFar)
          : roundMoney(totalCost * item.quantity_kg / totalKg);
        allocatedSoFar = roundMoney(allocatedSoFar + amount);
        return {
          source_type: item.source_type,
          source_id: item.source_id,
          order: item.source_type === 'BUYER_ORDER' ? item.source_doc._id : null,
          reservation: item.source_type === 'BUYER_RESERVATION' ? item.source_doc._id : null,
          order_id: item.source_ref,
          buyer_name: item.buyer?.name || 'Buyer',
          buyer_user: item.buyer?._id || null,
          crop_name: item.crop?.name || 'Unknown crop',
          grade: item.grade || '—',
          delivery_window: item.delivery_window,
          quantity_kg: item.quantity_kg,
          allocated_cost_bdt: amount,
        };
      });

      // Recheck allocation uniqueness immediately before saving to prevent double planning.
      const sourceKeys = allocations.map(a => a.source_id);
      const orderRefs = allocations.filter(a => a.order).map(a => a.order);
      const reservationRefs = allocations.filter(a => a.reservation).map(a => a.reservation);
      const duplicate = await SharedDelivery.exists({
        status: { $in: ['PLANNED', 'SCHEDULED', 'IN_TRANSIT'] },
        $or: [
          { 'allocations.source_id': { $in: sourceKeys } },
          ...(orderRefs.length ? [{ 'allocations.order': { $in: orderRefs } }] : []),
          ...(reservationRefs.length ? [{ 'allocations.reservation': { $in: reservationRefs } }] : []),
        ],
      });
      if (duplicate) throw new Error('At least one selected purchase was assigned to another planned delivery. Refresh the planning data.');

      const delivery = await SharedDelivery.create({
        delivery_id: `SD-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
        origin_hub: first.origin._id,
        destination_hub: first.destination._id,
        crop: first.crop._id,
        grade: first.grade,
        delivery_window: groupItems.every(item => item.delivery_window === first.delivery_window)
          ? first.delivery_window : 'MULTIPLE',
        truck_capacity_kg: capacity,
        total_quantity_kg: Number(totalKg.toFixed(2)),
        distance_km: route.distance_km,
        duration_minutes: route.duration_minutes,
        base_cost_bdt: baseCost,
        per_km_rate_bdt: rate,
        total_transport_cost_bdt: totalCost,
        route_geometry: route.geometry,
        route_source: route.source,
        allocations,
        created_by: userId,
      });
      created.push(delivery);
    }
  }
  return created;
}

module.exports = { createDeliveryPlans };
