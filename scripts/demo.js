// Additional records for the merged demo. Do not overwrite existing trades or decisions.
require('dotenv').config();
const mongoose = require('mongoose');
const Listing = require('../models/CropListing');
const { receiveDelivery } = require('../services/deliveries');
const User = require('../models/User');
const { entryDigest, receiptDigest, headSeal } = require('../services/history');
const Pool = require('../models/BuyerDemandPool');
const Reservation = require('../models/BuyerReservation');
const Collar = require('../models/MarketCollarConfig');
async function seed() {
  await require('../config/db')();
  const manager = await User.findOne({ phone: '01911000001' });
  const buyer = await User.findOne({ phone: '01811000001' });
  if (!manager || !buyer) throw Error('Run the base seed first.');
  await User.updateOne(
    { phone: '01811000003' },
    { $setOnInsert: { user_id: 'DEMO-BUYER3', role: 'BUYER', district: 'Dhaka', name: 'City Grocers' } },
    { upsert: true },
  );
  await User.updateOne(
    { phone: '01911000002' },
    {
      $setOnInsert: {
        user_id: 'DEMO-HUB-LEAD',
        role: 'HUB_MANAGER',
        district: 'Dhaka',
        name: 'Hub Manager',
      },
    },
    { upsert: true },
  );
  const tomato = await Listing.findOne({ listing_id: 'DEMO-LIST00004' });
  if (tomato)
    await Listing.updateOne(
      { listing_id: 'DEMO-LIST00006' },
      {
        $setOnInsert: {
          farmer: tomato.farmer,
          crop: tomato.crop,
          hub: tomato.hub,
          grade: 'A',
          quantity_kg: 75,
          available_kg: 75,
          asking_price_bdt: 50,
          harvest_date: new Date(Date.now() - 4 * 86400000),
          market_channel: 'RETAIL',
          retail_qty_kg: 75,
          auction_status: 'RETAIL_POOL',
        },
      },
      { upsert: true },
    );
  // An open bid demonstrates a compatible alternative without changing any prices.
  const stock=await Listing.findOne({listing_id:'DEMO-LIST00006'});
  if(stock) await require('../models/BuyerOrder').updateOne({order_id:'DEMO-TOMATO-BID'},{
    $setOnInsert:{buyer:buyer._id,crop:stock.crop,hub:stock.hub,preferred_origin_hub:stock.hub,
      grade:stock.grade,delivery_window:stock.delivery_window,order_type:'RETAIL',
      quantity_kg:25,remaining_kg:25,bid_price_bdt:42,status:'VALIDATED',
      reason_code:'DEMO_OPEN_BID',reason_explanation:'Demo buyer seeking 25 kg of tomato.'}
  },{upsert:true});
  for (const n of [1, 2, 3, 5, 6]) {
    const l = await Listing.findOne({ listing_id: 'DEMO-LIST0000' + n });
    if (!l) continue;
    const batch = await receiveDelivery('DEMO-B' + n, l.listing_id, l.quantity_kg);
    if ((n === 2 || n === 6) && !batch.inspections.length) {
      const entry = {
        kind: 'Inspection',
        grade: l.grade,
        decision: 'Approved',
        note: 'Seeded demo inspection',
        manager: manager._id,
        managerName: manager.name,
        managerId: manager.user_id,
        inspectedAt: new Date(),
      };
      entry.digest = entryDigest(receiptDigest(batch), 1, entry);
      await require('../models/DeliveryBatch').DeliveryBatch.updateOne(
        { _id: batch._id, seal: batch.seal },
        { $push: { inspections: entry }, $set: { seal: headSeal(batch._id, 1, entry.digest) } },
      );
    }
    if (n === 2) {
      const pool = await Pool.findOneAndUpdate(
        { pool_id: 'DEMO-LOCK' },
        {
          $setOnInsert: {
            listing: l._id,
            minimum_quantity_kg: 400,
            total_quantity_kg: 400,
            minimum_buyers: 3,
            total_buyers: 3,
            target_price_bdt: 36,
            farmer_confirmed: true,
            deadline: new Date(Date.now() + 86400000),
            status: 'PRICE_LOCKED',
            price_locked_at: new Date(),
          },
        },
        { upsert: true, returnDocument: 'after' },
      );
      for (const [index, kg] of [200, 100, 100].entries()) {
        const person = await User.findOne({ phone: '0181100000' + (index + 1) });
        await Reservation.updateOne(
          { reservation_id: 'DEMO-RES' + (index + 1) },
          {
            $setOnInsert: {
              buyer: person._id,
              listing: l._id,
              quantity_kg: kg,
              price_per_kg_bdt: 36,
              demand_pool: pool._id,
              status: 'CONFIRMED',
              confirmed_at: new Date(),
            },
          },
          { upsert: true },
        );
      }
    }
    if (n === 1)
      await Collar.updateOne(
        { crop: l.crop, grade: 'ALL', batch_label: 'DEFAULT' },
        {
          $setOnInsert: {
            config_id: 'DEMO-RICE',
            wholesale_threshold_kg: 500,
            p_ref_bdt: 70,
            f_max_bdt: 77,
            b_min_bdt: 63,
          },
        },
        { upsert: true },
      );
  }
  console.log('Receipts ready to issue. Admin 01911000001 • Farmer 01711000001 • Buyer 01811000001');
}
seed()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
