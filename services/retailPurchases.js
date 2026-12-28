const Order = require('../models/Order');

// Paid cart orders that still need transport. One row per order item, because
// items in the same order can be collected from different hubs.
async function getRetailPurchases() {
  const orders = await Order.find({
    payment_status: { $in: ['PAID', 'PARTIALLY_REFUNDED'] },
    settlement_status: { $ne: 'SETTLED' },
    delivery_confirmed: { $ne: true },
  })
    .populate('buyer', 'name user_id')
    .populate('pickup_hub', 'name hub_id district address latitude longitude is_active')
    .populate({
      path: 'items.listing',
      populate: [
        { path: 'crop', select: 'name crop_id' },
        { path: 'hub', select: 'name hub_id district address latitude longitude is_active' },
      ],
    })
    .sort({ createdAt: -1 })
    .lean();

  return orders.flatMap((order) => (order.items || []).flatMap((item, index) => {
    const listing = item.listing;
    if (!listing?.crop || !listing.hub?.is_active || !order.pickup_hub?.is_active) return [];
    return [{
      source_type: 'RETAIL_ORDER',
      source_id: `RO:${order._id}:${index}`,
      source_ref: order.items.length > 1 ? `${order.order_id}-${index + 1}` : order.order_id,
      buyer: order.buyer,
      crop: listing.crop,
      grade: item.grade,
      delivery_window: listing.delivery_window || 'WINDOW-2026-W1',
      origin: listing.hub,
      destination: order.pickup_hub,
      quantity_kg: Number(item.quantity_kg),
    }];
  }));
}

module.exports = { getRetailPurchases };
