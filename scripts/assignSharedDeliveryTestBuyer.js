/**
 * Assign only generated TST-SD test purchases to the buyer account you specify.
 * Also repairs buyer ownership on existing SharedDelivery allocations for those
 * test purchases, so the selected buyer can see the already-created truck plan.
 *
 * Usage:
 *   node scripts/assignSharedDeliveryTestBuyer.js --phone=01XXXXXXXXX
 *
 * This script never changes non-test purchases or user accounts.
 */
require('dotenv').config();
const mongoose = require('mongoose');
const User = require('../models/User');
const BuyerOrder = require('../models/BuyerOrder');
const BuyerReservation = require('../models/BuyerReservation');
const SharedDelivery = require('../models/SharedDelivery');

const arg = process.argv.find((value) => value.startsWith('--phone='));
const phone = arg ? arg.slice('--phone='.length).trim() : '';
const DEFAULT_MONGO_URI = 'mongodb://127.0.0.1:27017/krishishongjog';

(async () => {
  try {
    if (!phone) throw new Error('Missing buyer phone. Use --phone=YOUR_BUYER_PHONE.');
    await mongoose.connect(process.env.MONGO_URI || DEFAULT_MONGO_URI, { serverSelectionTimeoutMS: 8000 });
    const buyer = await User.findOne({ phone, role: 'BUYER' }).select('_id name phone user_id').lean();
    if (!buyer) throw new Error('No BUYER account was found for that phone number. Check the number and account role.');

    const [orders, reservations] = await Promise.all([
      BuyerOrder.find({ order_id: /^TST-SD-AUC-/ }).select('_id order_id').lean(),
      BuyerReservation.find({ reservation_id: /^TST-SD-RES-/ }).select('_id reservation_id').lean(),
    ]);
    if (!orders.length && !reservations.length) throw new Error('No generated TST-SD test purchases were found.');

    const [orderResult, reservationResult] = await Promise.all([
      BuyerOrder.updateMany({ _id: { $in: orders.map((row) => row._id) } }, { $set: { buyer: buyer._id } }),
      BuyerReservation.updateMany({ _id: { $in: reservations.map((row) => row._id) } }, { $set: { buyer: buyer._id } }),
    ]);

    const sourceIds = [
      ...orders.map((row) => `BO:${row._id}`),
      ...reservations.map((row) => `BR:${row._id}`),
    ];
    const deliveries = await SharedDelivery.find({ 'allocations.source_id': { $in: sourceIds } });
    let updatedAllocations = 0;
    for (const delivery of deliveries) {
      let changed = false;
      for (const allocation of delivery.allocations) {
        if (sourceIds.includes(allocation.source_id)) {
          allocation.buyer_user = buyer._id;
          allocation.buyer_name = buyer.name || 'Buyer';
          updatedAllocations += 1;
          changed = true;
        }
      }
      if (changed) await delivery.save();
    }

    console.log('Shared Delivery test purchases assigned successfully.');
    console.log(`Buyer: ${buyer.name || 'Buyer'} (${buyer.user_id || buyer.phone})`);
    console.log(`Auction test purchases updated: ${orderResult.modifiedCount}`);
    console.log(`Demand-pool test purchases updated: ${reservationResult.modifiedCount}`);
    console.log(`Existing shared-delivery allocations updated: ${updatedAllocations}`);
    console.log('Now log in to the website using this BUYER account and refresh My Delivery Tracking.');
  } catch (error) {
    console.error(`\nCould not assign test purchases: ${error.message}`);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect().catch(() => {});
  }
})();
