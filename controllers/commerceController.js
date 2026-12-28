const mongoose = require('mongoose');
const Counter = require('../models/Counter');
const User = require('../models/User');
const Hub = require('../models/Hub');
const CropListing = require('../models/CropListing');
const MarketCollarConfig = require('../models/MarketCollarConfig');
const Cart = require('../models/Cart');
const Order = require('../models/Order');
const Transaction = require('../models/Transaction');
const { MockPaymentProvider } = require('../services/mockPaymentProvider');

const paymentProvider = new MockPaymentProvider();
const DEFAULT_PLATFORM_FEE_PCT = Number(process.env.PLATFORM_FEE_PCT ?? 2);

function round2(n) {
  return Number(Number(n).toFixed(2));
}

function round3(n) {
  return Number(Number(n).toFixed(3));
}

function isValidId(id) {
  return mongoose.Types.ObjectId.isValid(id);
}

/**
 * Looks up active MarketCollarConfig (crop+grade first, then crop+ALL)
 * and computes live retail availability and max per-item cart cap.
 */
async function evaluateListingRetailRules(listing) {
  if (!listing) {
    return { eligible: false, liveRetailKg: 0, retailCapKg: null, maxAllowedKg: 0, reason: 'Listing not found.' };
  }

  const cropId = listing.crop?._id || listing.crop;
  const cfg =
    (await MarketCollarConfig.findOne({ crop: cropId, grade: listing.grade, is_active: true }).lean()) ||
    (await MarketCollarConfig.findOne({ crop: cropId, grade: 'ALL', is_active: true }).lean());

  // RETAIL/SPLIT listings sell from their retail allocation. Wholesale listings can
  // also be bought through the cart, from their remaining stock (retail cap still applies).
  const isSellable = listing.market_channel !== 'REJECTED';
  const stockKg = ['RETAIL', 'SPLIT'].includes(listing.market_channel)
    ? Math.min(Number(listing.retail_qty_kg ?? 0), Number(listing.available_kg ?? 0))
    : Number(listing.available_kg ?? 0);
  const liveRetailKg = round3(Math.max(0, stockKg));

  // Respect both explicit retail_max_cap_kg and strict retail < wholesale_threshold_kg
  let retailCapKg = null;
  if (cfg) {
    const caps = [];
    if (cfg.retail_max_cap_kg != null) caps.push(Number(cfg.retail_max_cap_kg));
    if (cfg.wholesale_threshold_kg != null && Number(cfg.wholesale_threshold_kg) > 1) {
      caps.push(Number(cfg.wholesale_threshold_kg) - 1);
    }
    if (caps.length) retailCapKg = Math.min(...caps);
  }

  if (listing.status === 'SOLD_OUT' || !isSellable || liveRetailKg <= 0) {
    return {
      eligible: false,
      liveRetailKg: 0,
      retailCapKg,
      maxAllowedKg: 0,
      reason: 'This listing is out of stock or not available for sale.',
    };
  }

  const maxAllowedKg = retailCapKg != null ? Math.min(liveRetailKg, retailCapKg) : liveRetailKg;
  return {
    eligible: true,
    liveRetailKg,
    retailCapKg,
    maxAllowedKg: round3(maxAllowedKg),
    reason: null,
  };
}

/**
 * Formats a buyer's cart with live listing details, stock, caps, and totals.
 */
async function buildCartResponse(buyerId) {
  const cart = await Cart.findOne({ buyer: buyerId })
    .populate({
      path: 'items.listing',
      populate: [
        { path: 'crop', select: 'crop_id name bangla_name category unit' },
        { path: 'farmer', select: 'user_id name district' },
        { path: 'hub', select: 'hub_id name district address' },
      ],
    })
    .lean();

  if (!cart || !cart.items.length) {
    return { buyerId, items: [], item_count: 0, total_kg: 0, subtotal_bdt: 0, estimated_fee_bdt: 0, platform_fee_pct: DEFAULT_PLATFORM_FEE_PCT };
  }

  const enrichedItems = [];
  let totalKg = 0;
  let subtotalBdt = 0;

  for (const item of cart.items) {
    if (!item.listing) continue;
    const rules = await evaluateListingRetailRules(item.listing);
    const unitPrice = round2(item.listing.asking_price_bdt);
    const qty = round3(item.quantity_kg);
    const lineTotal = round2(qty * unitPrice);

    totalKg += qty;
    subtotalBdt += lineTotal;

    enrichedItems.push({
      listing: item.listing._id,
      listing_id: item.listing.listing_id,
      crop: item.listing.crop,
      grade: item.listing.grade,
      farmer: item.listing.farmer,
      hub: item.listing.hub,
      market_channel: item.listing.market_channel,
      quantity_kg: qty,
      unit_price_bdt: unitPrice,
      line_total_bdt: lineTotal,
      live_retail_stock_kg: rules.liveRetailKg,
      retail_cap_kg: rules.retailCapKg,
      max_allowed_kg: rules.maxAllowedKg,
      in_stock: rules.eligible && qty <= rules.maxAllowedKg,
      stock_warning: !rules.eligible
        ? rules.reason
        : qty > rules.maxAllowedKg
        ? `Exceeds current max allowed (${rules.maxAllowedKg} kg). Please reduce quantity.`
        : null,
    });
  }

  const subtotal = round2(subtotalBdt);
  return {
    buyerId,
    items: enrichedItems,
    item_count: enrichedItems.length,
    total_kg: round3(totalKg),
    subtotal_bdt: subtotal,
    platform_fee_pct: DEFAULT_PLATFORM_FEE_PCT,
    estimated_fee_bdt: round2(subtotal * (DEFAULT_PLATFORM_FEE_PCT / 100)),
  };
}

// GET /api/v1/commerce/meta
exports.getMeta = async (req, res, next) => {
  try {
    const [buyers, hubs] = await Promise.all([
      User.find({ _id: req.user._id, role: 'BUYER' }).select('user_id name phone district').lean(),
      Hub.find({ is_active: true }).select('hub_id name district address').sort({ name: 1 }).lean(),
    ]);
    res.json({ status: 'ok', data: { buyers, hubs, platform_fee_pct: DEFAULT_PLATFORM_FEE_PCT } });
  } catch (err) {
    next(err);
  }
};

// GET /api/v1/commerce/cart?buyerId=...
exports.getCart = async (req, res, next) => {
  try {
    const buyerId = String(req.user._id);
    if (!buyerId || !isValidId(buyerId)) {
      return res.status(400).json({ message: 'A valid buyerId query parameter is required.' });
    }
    const cart = await buildCartResponse(buyerId);
    res.json({ status: 'ok', data: cart });
  } catch (err) {
    next(err);
  }
};

// POST /api/v1/commerce/cart/items
exports.addToCart = async (req, res, next) => {
  try {
    const { buyerId, listingId, quantity_kg } = req.body;
    const qty = round3(Number(quantity_kg));

    if (!isValidId(buyerId) || !isValidId(listingId)) {
      return res.status(400).json({ message: 'Valid buyerId and listingId are required.' });
    }
    if (!Number.isFinite(qty) || qty <= 0) {
      return res.status(400).json({ message: 'quantity_kg must be greater than 0.' });
    }

    const [buyer, listing] = await Promise.all([
      User.findById(buyerId).lean(),
      CropListing.findById(listingId).lean(),
    ]);
    if (!buyer || buyer.role !== 'BUYER') {
      return res.status(404).json({ message: 'Buyer account not found.' });
    }

    const rules = await evaluateListingRetailRules(listing);
    if (!rules.eligible) {
      return res.status(400).json({ message: rules.reason });
    }

    let cart = await Cart.findOne({ buyer: buyerId });
    if (!cart) {
      cart = await Cart.create({ buyer: buyerId, items: [] });
    }

    const existing = cart.items.find((i) => String(i.listing) === String(listingId));
    const newQty = round3((existing ? existing.quantity_kg : 0) + qty);

    if (newQty > rules.liveRetailKg) {
      return res.status(400).json({
        message: `Cannot add ${qty} kg. Only ${rules.liveRetailKg} kg retail stock is available (already in cart: ${existing?.quantity_kg || 0} kg).`,
      });
    }
    if (rules.retailCapKg != null && newQty > rules.retailCapKg) {
      return res.status(400).json({
        message: `Cannot exceed the retail quantity cap of ${rules.retailCapKg} kg per item (requested total: ${newQty} kg).`,
      });
    }

    if (existing) {
      existing.quantity_kg = newQty;
      existing.unit_price_bdt = round2(listing.asking_price_bdt);
    } else {
      cart.items.push({
        listing: listing._id,
        quantity_kg: newQty,
        unit_price_bdt: round2(listing.asking_price_bdt),
      });
    }
    await cart.save();

    const data = await buildCartResponse(buyerId);
    res.status(201).json({ status: 'ok', message: 'Item added to cart.', data });
  } catch (err) {
    next(err);
  }
};

// PATCH /api/v1/commerce/cart/items/:listingId
exports.updateCartItem = async (req, res, next) => {
  try {
    const { listingId } = req.params;
    const { buyerId, quantity_kg } = req.body;
    const qty = round3(Number(quantity_kg));

    if (!isValidId(buyerId) || !isValidId(listingId)) {
      return res.status(400).json({ message: 'Valid buyerId and listingId are required.' });
    }
    if (!Number.isFinite(qty) || qty < 0) {
      return res.status(400).json({ message: 'quantity_kg must be 0 or greater.' });
    }

    const cart = await Cart.findOne({ buyer: buyerId });
    if (!cart) return res.status(404).json({ message: 'Cart not found.' });

    const idx = cart.items.findIndex((i) => String(i.listing) === String(listingId));
    if (idx === -1) return res.status(404).json({ message: 'Item not found in cart.' });

    if (qty === 0) {
      cart.items.splice(idx, 1);
      await cart.save();
      const data = await buildCartResponse(buyerId);
      return res.json({ status: 'ok', message: 'Item removed from cart.', data });
    }

    const listing = await CropListing.findById(listingId).lean();
    const rules = await evaluateListingRetailRules(listing);
    if (!rules.eligible) {
      return res.status(400).json({ message: rules.reason });
    }
    if (qty > rules.liveRetailKg) {
      return res.status(400).json({
        message: `Requested ${qty} kg exceeds available retail stock (${rules.liveRetailKg} kg).`,
      });
    }
    if (rules.retailCapKg != null && qty > rules.retailCapKg) {
      return res.status(400).json({
        message: `Requested ${qty} kg exceeds the retail quantity cap (${rules.retailCapKg} kg).`,
      });
    }

    cart.items[idx].quantity_kg = qty;
    cart.items[idx].unit_price_bdt = round2(listing.asking_price_bdt);
    await cart.save();

    const data = await buildCartResponse(buyerId);
    res.json({ status: 'ok', message: 'Cart quantity updated.', data });
  } catch (err) {
    next(err);
  }
};

// DELETE /api/v1/commerce/cart/items/:listingId?buyerId=...
exports.removeCartItem = async (req, res, next) => {
  try {
    const { listingId } = req.params;
    const buyerId = String(req.user._id);
    if (!isValidId(buyerId) || !isValidId(listingId)) {
      return res.status(400).json({ message: 'Valid buyerId and listingId are required.' });
    }

    const cart = await Cart.findOne({ buyer: buyerId });
    if (!cart) return res.status(404).json({ message: 'Cart not found.' });

    cart.items = cart.items.filter((i) => String(i.listing) !== String(listingId));
    await cart.save();

    const data = await buildCartResponse(buyerId);
    res.json({ status: 'ok', message: 'Item removed from cart.', data });
  } catch (err) {
    next(err);
  }
};

// DELETE /api/v1/commerce/cart?buyerId=...
exports.clearCart = async (req, res, next) => {
  try {
    const buyerId = String(req.user._id);
    if (!isValidId(buyerId)) {
      return res.status(400).json({ message: 'Valid buyerId is required.' });
    }
    await Cart.findOneAndUpdate({ buyer: buyerId }, { $set: { items: [] } });
    const data = await buildCartResponse(buyerId);
    res.json({ status: 'ok', message: 'Cart cleared.', data });
  } catch (err) {
    next(err);
  }
};

// POST /api/v1/commerce/checkout
exports.checkout = async (req, res, next) => {
  const deducted = [];
  try {
    const {
      buyerId,
      pickupHubId,
      delivery_type = 'HUB_PICKUP',
      delivery_address = '',
      contact_phone = '',
      notes = '',
      payment_method = 'BKASH',
      wallet_number = '',
      simulate_outcome = 'SUCCESS',
    } = req.body;

    if (!isValidId(buyerId) || !isValidId(pickupHubId)) {
      return res.status(400).json({ message: 'Valid buyerId and pickupHubId are required.' });
    }
    if (!['HUB_PICKUP', 'HOME_DELIVERY'].includes(delivery_type)) {
      return res.status(400).json({ message: 'delivery_type must be HUB_PICKUP or HOME_DELIVERY.' });
    }
    if (delivery_type === 'HOME_DELIVERY' && !String(delivery_address).trim()) {
      return res.status(400).json({ message: 'delivery_address is required for Home Delivery.' });
    }

    const [buyer, hub, cart] = await Promise.all([
      User.findById(buyerId).lean(),
      Hub.findById(pickupHubId).lean(),
      Cart.findOne({ buyer: buyerId }).populate({
        path: 'items.listing',
        populate: [
          { path: 'crop', select: 'name' },
          { path: 'farmer', select: 'name' },
          { path: 'hub', select: 'name' },
        ],
      }),
    ]);

    if (!buyer) return res.status(404).json({ message: 'Buyer not found.' });
    if (!hub) return res.status(404).json({ message: 'Selected pickup hub not found.' });
    if (!cart || !cart.items.length) {
      return res.status(400).json({ message: 'Your cart is empty.' });
    }

    const effectivePhone = String(contact_phone || buyer.phone || '').trim();
    if (!effectivePhone) {
      return res.status(400).json({ message: 'A contact phone number is required.' });
    }
    const effectiveWallet = String(wallet_number || effectivePhone).trim();

    // 1. Validate every item's live retail eligibility and caps before deducting stock
    for (const item of cart.items) {
      const rules = await evaluateListingRetailRules(item.listing);
      if (!rules.eligible) {
        return res.status(409).json({
          message: `${item.listing?.crop?.name || 'Item'}: ${rules.reason}`,
        });
      }
      if (item.quantity_kg > rules.maxAllowedKg) {
        return res.status(409).json({
          message: `${item.listing.crop.name} quantity (${item.quantity_kg} kg) exceeds max allowed (${rules.maxAllowedKg} kg). Please update your cart.`,
        });
      }
    }

    // 2. Atomically deduct reserved retail stock (with rollback on conflict)
    const orderItems = [];
    let orderTotal = 0;

    for (const item of cart.items) {
      const qty = round3(item.quantity_kg);
      const usesRetailPool = ['RETAIL', 'SPLIT'].includes(item.listing.market_channel);
      const stockChange = usesRetailPool ? { retail_qty_kg: -qty, available_kg: -qty } : { available_kg: -qty };
      const updated = await CropListing.findOneAndUpdate(
        {
          _id: item.listing._id,
          status: { $ne: 'SOLD_OUT' },
          market_channel: item.listing.market_channel,
          available_kg: { $gte: qty },
          ...(usesRetailPool ? { retail_qty_kg: { $gte: qty } } : {}),
        },
        { $inc: stockChange },
        { returnDocument: 'after' }
      );

      if (!updated) {
        // Roll back previously deducted items
        for (const prev of deducted) {
          await CropListing.findByIdAndUpdate(prev.id, {
            $inc: prev.restore,
            $set: { status: 'AVAILABLE' },
          });
        }
        return res.status(409).json({
          message: `Insufficient stock for ${item.listing.crop.name} (${item.listing.listing_id}). Please refresh your cart.`,
        });
      }

      // Only mark SOLD_OUT if total available stock (retail + wholesale) hits 0
      if (updated.available_kg <= 0) {
        updated.available_kg = 0;
        updated.retail_qty_kg = Math.max(0, updated.retail_qty_kg);
        updated.status = 'SOLD_OUT';
        await updated.save();
      }

      const restore = Object.fromEntries(Object.entries(stockChange).map(([key, value]) => [key, -value]));
      deducted.push({ id: updated._id, restore });

      const unitPrice = round2(item.listing.asking_price_bdt);
      const lineTotal = round2(qty * unitPrice);
      orderTotal = round2(orderTotal + lineTotal);

      orderItems.push({
        listing: item.listing._id,
        listing_id: item.listing.listing_id,
        farmer: item.listing.farmer._id,
        farmer_name: item.listing.farmer.name,
        crop_name: item.listing.crop.name,
        grade: item.listing.grade,
        hub_name: item.listing.hub.name,
        quantity_kg: qty,
        unit_price_bdt: unitPrice,
        line_total_bdt: lineTotal,
      });
    }

    // 3. Create Order record and clear cart
    const order_id = await Counter.getNextId('retail_order', 'RORD-');
    const order = await Order.create({
      order_id,
      buyer: buyer._id,
      items: orderItems,
      pickup_hub: hub._id,
      delivery_type,
      delivery_address: String(delivery_address || '').trim(),
      contact_phone: effectivePhone,
      notes: String(notes || '').trim(),
      order_total_bdt: orderTotal,
      paid_amount_bdt: 0,
      refunded_amount_bdt: 0,
      platform_fee_pct: DEFAULT_PLATFORM_FEE_PCT,
      payment_method,
      payment_status: 'UNPAID',
      settlement_status: 'PENDING',
    });

    cart.items = [];
    await cart.save();

    // 4. Process payment through isolated MockPaymentProvider
    const paymentResult = paymentProvider.charge({
      method: payment_method,
      walletNumber: effectiveWallet,
      amountBdt: orderTotal,
      orderId: order_id,
      simulateOutcome: simulate_outcome,
    });

    const isSuccess = paymentResult.status === 'SUCCESS';
    const transaction_id = await Counter.getNextId('transaction', 'TXN-');

    const transaction = await Transaction.create({
      transaction_id,
      order: order._id,
      order_id: order.order_id,
      type: 'PAYMENT',
      status: isSuccess ? 'HELD' : 'FAILED',
      amount_bdt: orderTotal,
      provider: paymentResult.provider,
      provider_ref: paymentResult.providerRef,
      reason: paymentResult.message,
      meta: {
        wallet_number: effectiveWallet,
        failure_reason: paymentResult.failureReason,
      },
    });

    if (isSuccess) {
      order.payment_status = 'PAID';
      order.paid_amount_bdt = orderTotal;
      order.settlement_status = 'HELD';
    } else {
      order.payment_status = 'FAILED';
      order.settlement_status = 'PENDING';
    }
    await order.save();

    const populatedOrder = await Order.findById(order._id)
      .populate('buyer', 'user_id name phone district')
      .populate('pickup_hub', 'hub_id name district address')
      .lean();

    req.app.get('io')?.emit('commerce:updated', { type: 'ORDER_CREATED', order_id });

    res.status(201).json({
      status: isSuccess ? 'ok' : 'payment_failed',
      message: isSuccess
        ? `Order ${order_id} placed! ৳${orderTotal.toFixed(2)} held in escrow (${transaction_id}).`
        : `Order ${order_id} created with reserved stock, but payment failed: ${paymentResult.message}`,
      order: populatedOrder,
      transaction,
      paymentResult,
    });
  } catch (err) {
    // Safety rollback if unexpected error occurred after stock deduction
    for (const prev of deducted) {
      await CropListing.findByIdAndUpdate(prev.id, {
        $inc: prev.restore,
        $set: { status: 'AVAILABLE' },
      }).catch(() => {});
    }
    next(err);
  }
};

// POST /api/v1/commerce/orders/:orderId/pay (Retry payment on FAILED/UNPAID order)
exports.retryPayment = async (req, res, next) => {
  try {
    const { orderId } = req.params;
    const {
      payment_method,
      wallet_number,
      simulate_outcome = 'SUCCESS',
    } = req.body;

    const order = await Order.findOne({ order_id: orderId });
    if (!order) return res.status(404).json({ message: `Order "${orderId}" not found.` });

    if (!['UNPAID', 'FAILED'].includes(order.payment_status)) {
      return res.status(400).json({
        message: `Order ${orderId} cannot be charged again (current status: ${order.payment_status}).`,
      });
    }

    const method = payment_method || order.payment_method;
    const wallet = String(wallet_number || order.contact_phone).trim();

    const paymentResult = paymentProvider.charge({
      method,
      walletNumber: wallet,
      amountBdt: order.order_total_bdt,
      orderId: order.order_id,
      simulateOutcome: simulate_outcome,
    });

    const isSuccess = paymentResult.status === 'SUCCESS';
    const transaction_id = await Counter.getNextId('transaction', 'TXN-');

    const transaction = await Transaction.create({
      transaction_id,
      order: order._id,
      order_id: order.order_id,
      type: 'PAYMENT',
      status: isSuccess ? 'HELD' : 'FAILED',
      amount_bdt: order.order_total_bdt,
      provider: paymentResult.provider,
      provider_ref: paymentResult.providerRef,
      reason: paymentResult.message,
      meta: {
        wallet_number: wallet,
        retry: true,
        failure_reason: paymentResult.failureReason,
      },
    });

    order.payment_method = paymentResult.provider;
    if (isSuccess) {
      order.payment_status = 'PAID';
      order.paid_amount_bdt = order.order_total_bdt;
      order.settlement_status = 'HELD';
    } else {
      order.payment_status = 'FAILED';
      order.settlement_status = 'PENDING';
    }
    await order.save();

    req.app.get('io')?.emit('commerce:updated', { type: 'PAYMENT_RETRIED', order_id: order.order_id });

    res.json({
      status: isSuccess ? 'ok' : 'payment_failed',
      message: paymentResult.message,
      order,
      transaction,
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/v1/commerce/orders/:orderId/refund
exports.refundOrder = async (req, res, next) => {
  try {
    const { orderId } = req.params;
    const { amount_bdt, reason = 'Buyer refund request' } = req.body;

    const order = await Order.findOne({ order_id: orderId });
    if (!order) return res.status(404).json({ message: `Order "${orderId}" not found.` });

    if (order.settlement_status === 'SETTLED') {
      return res.status(400).json({
        message: `Order ${orderId} is already SETTLED to the farmer and cannot be refunded through escrow.`,
      });
    }

    if (!['PAID', 'PARTIALLY_REFUNDED'].includes(order.payment_status)) {
      return res.status(400).json({
        message: `Refunds are only allowed on PAID or PARTIALLY_REFUNDED orders (current: ${order.payment_status}).`,
      });
    }

    const refundableBalance = round2(order.paid_amount_bdt - order.refunded_amount_bdt);
    const refundAmount = round2(Number(amount_bdt));

    if (!Number.isFinite(refundAmount) || refundAmount <= 0) {
      return res.status(400).json({ message: 'Refund amount must be strictly greater than 0.' });
    }
    if (refundAmount > refundableBalance) {
      return res.status(400).json({
        message: `Refund amount ৳${refundAmount.toFixed(2)} exceeds remaining refundable balance ৳${refundableBalance.toFixed(2)}.`,
      });
    }

    const lastPaymentTx = await Transaction.findOne({
      order: order._id,
      type: 'PAYMENT',
      status: 'HELD',
    }).sort({ createdAt: -1 });

    const refundResult = paymentProvider.refund({
      method: order.payment_method,
      amountBdt: refundAmount,
      orderId: order.order_id,
      originalProviderRef: lastPaymentTx?.provider_ref || '',
      reason,
    });

    const transaction_id = await Counter.getNextId('transaction', 'TXN-');
    const transaction = await Transaction.create({
      transaction_id,
      order: order._id,
      order_id: order.order_id,
      type: 'REFUND',
      status: 'REFUNDED',
      amount_bdt: refundAmount,
      provider: refundResult.provider,
      provider_ref: refundResult.providerRef,
      reason: String(reason || 'Buyer refund request').trim(),
      meta: {
        previous_refunded_bdt: order.refunded_amount_bdt,
        remaining_after_refund_bdt: round2(refundableBalance - refundAmount),
      },
    });

    const newRefunded = round2(order.refunded_amount_bdt + refundAmount);
    order.refunded_amount_bdt = newRefunded;

    if (newRefunded >= order.paid_amount_bdt) {
      order.payment_status = 'REFUNDED';
      order.settlement_status = 'PENDING';
    } else {
      order.payment_status = 'PARTIALLY_REFUNDED';
      order.settlement_status = 'HELD';
    }
    await order.save();

    req.app.get('io')?.emit('commerce:updated', { type: 'ORDER_REFUNDED', order_id: order.order_id });

    res.json({
      status: 'ok',
      message: `Refund of ৳${refundAmount.toFixed(2)} recorded (${order.payment_status}).`,
      order,
      transaction,
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/v1/commerce/orders/:orderId/settle
exports.settleOrder = async (req, res, next) => {
  try {
    const { orderId } = req.params;
    const order = await Order.findOne({ order_id: orderId });
    if (!order) return res.status(404).json({ message: `Order "${orderId}" not found.` });

    if (order.settlement_status === 'SETTLED') {
      return res.status(400).json({ message: `Order ${orderId} is already SETTLED.` });
    }
    if (order.settlement_status !== 'HELD' || !['PAID', 'PARTIALLY_REFUNDED'].includes(order.payment_status)) {
      return res.status(400).json({
        message: `Order ${orderId} cannot be settled because no escrow funds are currently HELD (payment: ${order.payment_status}, settlement: ${order.settlement_status}).`,
      });
    }

    if (!order.delivery_confirmed || !order.deliveredAt || (order.complaint && !order.complaint.resolvedAt)) {
      return res.status(409).json({message:'Buyer OTP confirmation and resolution of any delivery dispute are required before settlement.'});
    }
    // When unrefunded, netAmount === order_total_bdt
    const netAmount = round2(order.paid_amount_bdt - order.refunded_amount_bdt);
    const platformFeeBdt = round2(netAmount * (order.platform_fee_pct / 100));
    const farmerPayoutBdt = round2(Math.max(0, netAmount - platformFeeBdt));

    const settlementResult = paymentProvider.settle({
      orderId: order.order_id,
      payoutAmountBdt: farmerPayoutBdt,
      platformFeeBdt,
    });

    const transaction_id = await Counter.getNextId('transaction', 'TXN-');
    const transaction = await Transaction.create({
      transaction_id,
      order: order._id,
      order_id: order.order_id,
      type: 'SETTLEMENT',
      status: 'SETTLED',
      amount_bdt: farmerPayoutBdt,
      provider: settlementResult.provider,
      provider_ref: settlementResult.providerRef,
      reason: `Pickup/delivery confirmed. Payout = ৳${netAmount.toFixed(2)} - ৳${platformFeeBdt.toFixed(2)} (${order.platform_fee_pct}% fee).`,
      meta: {
        order_total_bdt: order.order_total_bdt,
        refunded_amount_bdt: order.refunded_amount_bdt,
        net_amount_bdt: netAmount,
        platform_fee_pct: order.platform_fee_pct,
        platform_fee_bdt: platformFeeBdt,
        farmer_payout_bdt: farmerPayoutBdt,
      },
    });

    order.platform_fee_bdt = platformFeeBdt;
    order.farmer_payout_bdt = farmerPayoutBdt;
    order.settlement_status = 'SETTLED';

    order.settled_at = new Date();
    await order.save();

    req.app.get('io')?.emit('commerce:updated', { type: 'ORDER_SETTLED', order_id: order.order_id });

    res.json({
      status: 'ok',
      message: settlementResult.message,
      order,
      transaction,
    });
  } catch (err) {
    next(err);
  }
};

// GET /api/v1/commerce/overview
exports.getOverview = async (req, res, next) => {
  try {
    const { buyerId = '', settlement_status = '', tx_type = '' } = req.query;

    const orderFilter = {};
    if (buyerId && isValidId(buyerId)) orderFilter.buyer = buyerId;
    if (settlement_status) orderFilter.settlement_status = settlement_status;

    const txFilter = {};
    if (tx_type) txFilter.type = tx_type;

    const [orders, transactions, allOrders, allTx] = await Promise.all([
      Order.find(orderFilter)
        .populate('buyer', 'user_id name phone district')
        .populate('pickup_hub', 'hub_id name district address')
        .sort({ createdAt: -1 })
        .lean(),
      Transaction.find(txFilter).sort({ createdAt: -1 }).limit(100).lean(),
      Order.find().lean(),
      Transaction.find().lean(),
    ]);

    const kpis = {
      total_orders: allOrders.length,
      held_escrow_bdt: round2(
        allOrders
          .filter((o) => o.settlement_status === 'HELD')
          .reduce((sum, o) => sum + (Number(o.paid_amount_bdt || 0) - Number(o.refunded_amount_bdt || 0)), 0)
      ),
      total_refunded_bdt: round2(
        allTx
          .filter((t) => t.type === 'REFUND' && t.status === 'REFUNDED')
          .reduce((sum, t) => sum + Number(t.amount_bdt || 0), 0)
      ),
      total_settled_bdt: round2(
        allTx
          .filter((t) => t.type === 'SETTLEMENT' && t.status === 'SETTLED')
          .reduce((sum, t) => sum + Number(t.amount_bdt || 0), 0)
      ),
      platform_fees_bdt: round2(
        allOrders
          .filter((o) => o.settlement_status === 'SETTLED')
          .reduce((sum, o) => sum + Number(o.platform_fee_bdt || 0), 0)
      ),
    };

    res.json({
      status: 'ok',
      data: { kpis, orders, transactions, platform_fee_pct: DEFAULT_PLATFORM_FEE_PCT },
    });
  } catch (err) {
    next(err);
  }
};
