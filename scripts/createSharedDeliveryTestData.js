/**
 * Shared Delivery test-data generator
 *
 * Creates:
 *   - 4 dedicated test BUYER accounts (reused on future runs)
 *   - 4 matched Double Auction purchases
 *   - 4 PRICE_LOCKED Demand Pools
 *   - 4 confirmed Demand Pool reservations
 *
 * Total: 8 purchases, 4,800 kg.
 *
 * Commands:
 *   node scripts/createSharedDeliveryTestData.js
 *   node scripts/createSharedDeliveryTestData.js --cleanup
 *   node scripts/createSharedDeliveryTestData.js --cleanup --remove-test-deliveries
 *
 * IMPORTANT:
 * - Does not reset the database.
 * - Does not delete real buyers, farmers, crops or hubs.
 * - Test buyers are retained after cleanup.
 * - A delivery is deleted only when EVERY allocation is
 *   positively identified as a TST-SD test purchase.
 */

require('dotenv').config();

const mongoose = require('mongoose');

const User = require('../models/User');
const Crop = require('../models/Crop');
const Hub = require('../models/Hub');
const CropListing = require('../models/CropListing');
const BuyerOrder = require('../models/BuyerOrder');
const BuyerDemandPool = require('../models/BuyerDemandPool');
const BuyerReservation = require('../models/BuyerReservation');
const SharedDelivery = require('../models/SharedDelivery');
const AuctionBatchAudit = require('../models/AuctionBatchAudit');

const PREFIX = 'TST-SD-';
const QUANTITY_KG = 600;
const TEST_WINDOW = 'WINDOW-TEST-SHARED-DELIVERY';
const TEST_PRICE = 70;

const TEST_BUYERS = [
  {
    user_id: 'TST-SD-BUYER-01',
    name: 'Shared Delivery Test Buyer A',
    phone: '01990001001',
  },
  {
    user_id: 'TST-SD-BUYER-02',
    name: 'Shared Delivery Test Buyer B',
    phone: '01990001002',
  },
  {
    user_id: 'TST-SD-BUYER-03',
    name: 'Shared Delivery Test Buyer C',
    phone: '01990001003',
  },
  {
    user_id: 'TST-SD-BUYER-04',
    name: 'Shared Delivery Test Buyer D',
    phone: '01990001004',
  },
];

function log(message) {
  console.log(message);
}

function isTestId(value) {
  return typeof value === 'string' && value.startsWith(PREFIX);
}

async function connectDatabase() {
  const uri =
    process.env.MONGO_URI ||
    'mongodb://127.0.0.1:27017/krishishongjog';

  await mongoose.connect(uri);

  log(`Connected to MongoDB database: ${mongoose.connection.name}`);
}

/**
 * Reuse dedicated test buyers.
 * If their phone or user_id belongs to another account,
 * stop instead of modifying that account.
 */
async function getOrCreateTestBuyers() {
  const buyers = [];

  for (const data of TEST_BUYERS) {
    const byId = await User.findOne({ user_id: data.user_id });
    const byPhone = await User.findOne({ phone: data.phone });

    if (byId && (byId.role !== 'BUYER' || byId.phone !== data.phone)) {
      throw new Error(
        `Test buyer ID ${data.user_id} is already used by a different account.`
      );
    }

    if (byPhone && (byPhone.role !== 'BUYER' || byPhone.user_id !== data.user_id)) {
      throw new Error(
        `Test phone ${data.phone} is already registered to another account. ` +
        'No existing account was changed.'
      );
    }

    let buyer = byId || byPhone;

    if (!buyer) {
      buyer = await User.create({
        user_id: data.user_id,
        name: data.name,
        role: 'BUYER',
        phone: data.phone,
        district: 'Dhaka',
        registration_method: 'EXISTING',
      });

      log(`Created test buyer: ${data.name}`);
    } else {
      log(`Reusing test buyer: ${data.name}`);
    }

    buyers.push(buyer);
  }

  return buyers;
}

async function getProjectResources() {
  const [farmer, crop, hubs] = await Promise.all([
    User.findOne({ role: 'FARMER' }).sort({ createdAt: 1 }),
    Crop.findOne({}),
    Hub.find({
      is_active: true,
      latitude: { $ne: null },
      longitude: { $ne: null },
    }).sort({ name: 1 }),
  ]);

  if (!farmer) {
    throw new Error('No existing FARMER account found.');
  }

  if (!crop) {
    throw new Error('No crop found in the Crop collection.');
  }

  const validHubs = hubs.filter(
    (hub) =>
      Number.isFinite(Number(hub.latitude)) &&
      Number.isFinite(Number(hub.longitude))
  );

  if (validHubs.length < 2) {
    throw new Error(
      'At least two active hubs with valid coordinates are required.'
    );
  }

  return {
    farmer,
    crop,
    origin: validHubs[0],
    destination: validHubs[1],
  };
}

async function checkExistingTestData() {
  const [orders, listings, pools, reservations, audits] = await Promise.all([
    BuyerOrder.countDocuments({ order_id: new RegExp(`^${PREFIX}AUC-`) }),
    CropListing.countDocuments({ listing_id: new RegExp(`^${PREFIX}LIST-`) }),
    BuyerDemandPool.countDocuments({ pool_id: new RegExp(`^${PREFIX}POOL-`) }),
    BuyerReservation.countDocuments({ reservation_id: new RegExp(`^${PREFIX}RES-`) }),
    AuctionBatchAudit.countDocuments({ batch_id: new RegExp(`^${PREFIX}BATCH-`) }),
  ]);

  const total = orders + listings + pools + reservations + audits;

  if (total > 0) {
    throw new Error(
      `Test data already exists: ${orders} auction orders, ` +
      `${listings} listings, ${pools} pools, ${reservations} reservations, ${audits} auction audit batches. ` +
      'Run cleanup first.'
    );
  }
}

/**
 * Remove test delivery records only when every allocation
 * is positively identified as a test purchase.
 */
async function removeSafeTestDeliveries() {
  const deliveries = await SharedDelivery.find({
    $or: [
      { 'allocations.order_id': new RegExp(`^${PREFIX}`) },
      { 'allocations.source_id': new RegExp(`^(BO|BR):`) },
    ],
  });

  let removed = 0;

  for (const delivery of deliveries) {
    const allocations = delivery.allocations || [];

    const allAreTestPurchases =
      allocations.length > 0 &&
      allocations.every((allocation) => {
        const orderId = String(allocation.order_id || '');
        const sourceId = String(allocation.source_id || '');

        return (
          isTestId(orderId) &&
          (
            sourceId.startsWith('BO:') ||
            sourceId.startsWith('BR:')
          )
        );
      });

    if (!allAreTestPurchases) {
      log(
        `SKIPPED delivery ${delivery.delivery_id}: ` +
        'it contains a real or unidentified allocation.'
      );
      continue;
    }

    await SharedDelivery.deleteOne({ _id: delivery._id });

    log(
      `Removed test-only delivery ${delivery.delivery_id} ` +
      `(${delivery.status}, ${allocations.length} allocations).`
    );

    removed += 1;
  }

  return removed;
}

async function cleanupTestData(removeDeliveries) {
  if (removeDeliveries) {
    await removeSafeTestDeliveries();
  }

  const testOrders = await BuyerOrder.find({
    order_id: new RegExp(`^${PREFIX}AUC-`),
  }).select('_id order_id');

  const testReservations = await BuyerReservation.find({
    reservation_id: new RegExp(`^${PREFIX}RES-`),
  }).select('_id reservation_id');

  const orderObjectIds = testOrders.map((item) => item._id);
  const reservationObjectIds = testReservations.map((item) => item._id);

  // Check for references before deleting source purchases.
  const referencingDeliveries = await SharedDelivery.find({
    $or: [
      { 'allocations.order': { $in: orderObjectIds } },
      { 'allocations.reservation': { $in: reservationObjectIds } },
      {
        'allocations.order_id': {
          $in: [
            ...testOrders.map((item) => item.order_id),
            ...testReservations.map((item) => item.reservation_id),
          ],
        },
      },
    ],
  }).select('delivery_id status');

  if (referencingDeliveries.length > 0) {
    const ids = referencingDeliveries
      .map((item) => `${item.delivery_id} (${item.status})`)
      .join(', ');

    throw new Error(
      `Cleanup stopped. Test purchases are still attached to: ${ids}. ` +
      'Inspect these deliveries first. Use --cleanup --remove-test-deliveries ' +
      'to remove only deliveries containing exclusively identified test purchases.'
    );
  }

  const [orderResult, reservationResult, poolResult, listingResult, auditResult] =
    await Promise.all([
      BuyerOrder.deleteMany({
        order_id: new RegExp(`^${PREFIX}AUC-`),
      }),
      BuyerReservation.deleteMany({
        reservation_id: new RegExp(`^${PREFIX}RES-`),
      }),
      BuyerDemandPool.deleteMany({
        pool_id: new RegExp(`^${PREFIX}POOL-`),
      }),
      CropListing.deleteMany({ listing_id: new RegExp(`^${PREFIX}LIST-`) }),
      AuctionBatchAudit.deleteMany({ batch_id: new RegExp(`^${PREFIX}BATCH-`) }),
    ]);

  log('\nTest data cleanup completed.');
  log(`Auction orders removed: ${orderResult.deletedCount}`);
  log(`Reservations removed: ${reservationResult.deletedCount}`);
  log(`Demand pools removed: ${poolResult.deletedCount}`);
  log(`Test listings removed: ${listingResult.deletedCount}`);
  log(`Test auction audit batches removed: ${auditResult.deletedCount}`);
  log('Dedicated test buyer accounts were retained.');
}

async function generateTestData() {
  await checkExistingTestData();

  const buyers = await getOrCreateTestBuyers();
  const { farmer, crop, origin, destination } =
    await getProjectResources();

  const harvestDate = new Date();
  harvestDate.setDate(harvestDate.getDate() + 7);

  const poolDeadline = new Date();
  poolDeadline.setDate(poolDeadline.getDate() + 14);

  log('\nCreating four Double Auction purchases...');
  const auctionTrades = [];

  for (let i = 0; i < 4; i += 1) {
    const suffix = `0${i + 1}`;
    const auctionListing = await CropListing.create({
      listing_id: `${PREFIX}LIST-AUC-${suffix}`,
      farmer: farmer._id,
      crop: crop._id,
      hub: origin._id,
      grade: 'A',
      quantity_kg: QUANTITY_KG,
      available_kg: 0,
      asking_price_bdt: TEST_PRICE,
      harvest_date: harvestDate,
      status: 'SOLD_OUT',
      delivery_window: TEST_WINDOW,
      market_channel: 'WHOLESALE',
      wholesale_qty_kg: 0,
      retail_qty_kg: 0,
      auction_status: 'MATCHED',
      reason_code: 'TEST_DATA_MATCHED',
      reason_explanation: 'Synthetic seller listing linked to a test auction trade for farmer delivery tracking.',
    });

    const order = await BuyerOrder.create({
      order_id: `${PREFIX}AUC-0${i + 1}`,
      buyer: buyers[i]._id,
      crop: crop._id,
      hub: destination._id,
      preferred_origin_hub: origin._id,
      grade: 'A',
      delivery_window: TEST_WINDOW,
      order_type: 'WHOLESALE',
      quantity_kg: QUANTITY_KG,
      filled_kg: QUANTITY_KG,
      remaining_kg: 0,
      bid_price_bdt: 80,
      clearing_price_bdt: 75,
      status: 'MATCHED',
      reason_code: 'TEST_BUYER_DEMAND',
      reason_explanation: 'Automated test purchase created to verify Shared Delivery grouping and buyer tracking.',
    });

    auctionTrades.push({
      trade_id: `${PREFIX}TRADE-${suffix}`,
      listing_id: auctionListing.listing_id,
      farmer_name: farmer.name,
      order_id: order.order_id,
      buyer_name: buyers[i].name,
      matched_kg: QUANTITY_KG,
      clearing_price_bdt: 75,
      total_value_bdt: QUANTITY_KG * 75,
      explanation: 'Synthetic test trade used only to connect the test buyer order to its farmer listing.',
    });

    log(`Created ${order.order_id} for ${buyers[i].name}`);
  }

  await AuctionBatchAudit.create({
    batch_id: `${PREFIX}BATCH-01`,
    delivery_window: TEST_WINDOW,
    triggered_by: 'TEST_SCRIPT',
    summary: { total_trades_count: auctionTrades.length, total_cleared_kg: auctionTrades.length * QUANTITY_KG },
    trades: auctionTrades,
  });
  log('Created one test auction audit batch linking each auction purchase to its farmer listing.');

  log('\nCreating four Demand Pool purchases...');

  for (let i = 0; i < 4; i += 1) {
    const listingId = `${PREFIX}LIST-0${i + 1}`;
    const poolId = `${PREFIX}POOL-0${i + 1}`;
    const reservationId = `${PREFIX}RES-0${i + 1}`;

    const listing = await CropListing.create({
      listing_id: listingId,
      farmer: farmer._id,
      crop: crop._id,
      hub: origin._id,
      grade: 'A',
      quantity_kg: QUANTITY_KG,
      available_kg: QUANTITY_KG,
      asking_price_bdt: TEST_PRICE,
      harvest_date: harvestDate,
      status: 'AVAILABLE',
      delivery_window: TEST_WINDOW,
      market_channel: 'WHOLESALE',
    });

    const pool = await BuyerDemandPool.create({
      pool_id: poolId,
      listing: listing._id,
      minimum_quantity_kg: 500,
      total_quantity_kg: QUANTITY_KG,
      minimum_buyers: 1,
      total_buyers: 1,
      target_price_bdt: TEST_PRICE,
      farmer_confirmed: true,
      deadline: poolDeadline,
      status: 'PRICE_LOCKED',
      price_locked_at: new Date(),
    });

    await BuyerReservation.create({
      reservation_id: reservationId,
      buyer: buyers[i]._id,
      listing: listing._id,
      delivery_hub: destination._id,
      quantity_kg: QUANTITY_KG,
      price_per_kg_bdt: TEST_PRICE,
      demand_pool: pool._id,
      status: 'CONFIRMED',
      confirmed_at: new Date(),
    });

    log(
      `Created ${reservationId} for ${buyers[i].name}`
    );
  }

  log('\n========================================');
  log('SHARED DELIVERY TEST DATA GENERATED');
  log('========================================');
  log(`Crop: ${crop.name || crop.crop_id}`);
  log(`Grade: A`);
  log(`Origin: ${origin.name} (${origin.district})`);
  log(`Destination: ${destination.name} (${destination.district})`);
  log(`Delivery window: ${TEST_WINDOW}`);
  log(`Quantity per purchase: ${QUANTITY_KG} kg`);
  log('Double Auction purchases: 4');
  log('Auction seller links: 4 (for farmer delivery-charge tracking)');
  log('Demand Pool reservations: 4');
  log('Total purchases: 8');
  log('Total quantity: 4,800 kg');

  log('\nTEST BUYER LOGIN ACCOUNTS');
  log('Use these phone numbers with the existing buyer login:');

  for (const buyer of buyers) {
    log(`${buyer.name}: ${buyer.phone}`);
  }

  log('\nNote: All four test buyers receive one auction purchase');
  log('and one demand-pool reservation.');
  log('========================================\n');
}

async function main() {
  const cleanup = process.argv.includes('--cleanup');
  const removeDeliveries = process.argv.includes('--remove-test-deliveries');

  try {
    await connectDatabase();

    if (cleanup) {
      await cleanupTestData(removeDeliveries);
    } else {
      await generateTestData();
    }
  } catch (error) {
    console.error('\nShared Delivery test-data script failed:');
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

main();
