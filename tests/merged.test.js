const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fork, execFileSync } = require('node:child_process');
const { randomUUID, randomBytes } = require('node:crypto');
const mongoose = require('mongoose');
const { freshness, totals } = require('../services/settlement');
const root = require('node:path').resolve(__dirname, '..');

test('Freshness suppresses markdowns on locked, unapproved or overdue produce', () => {
  const now = Date.now();
  const lot = {
    crop: { name: 'Tomato' },
    hub: { name: 'Central' },
    harvest_date: new Date(now - 4 * 86400000),
    asking_price_bdt: 50,
    hubReview: 'Approved',
  };
  assert.equal(freshness(lot, false, now).suggested, 40);
  assert.equal(freshness(lot, true, now).suggested, null);
  assert.equal(freshness({ ...lot, hubReview: 'Pending' }, false, now).suggested, null);
  assert.equal(freshness(lot, false, now + 86400000).status, 'Reinspect');
  assert.throws(() => totals(1, 2, -2, 0));
  assert.throws(() => totals(1, 2, 2, 1));
});
test('Merged routes on a disposable local MongoDB database', { timeout: 60000 }, async (t) => {
  const name = 'merged_test_' + randomUUID().replaceAll('-', '');
  const port = Number(process.env.TEST_MONGO_PORT || 27017);
  const env = {
    ...process.env,
    PLANTNET_API_KEY: '',
    MONGO_URI: 'mongodb://127.0.0.1:' + port + '/' + name,
    PORT: '0',
    HOST: '127.0.0.1',
    JWT_SECRET: randomBytes(32).toString('hex'),
    HISTORY_KEY: randomBytes(32).toString('hex'),
    LOCAL_DEMO_MANAGER: 'true',
    REQUIRE_MANAGER_LOGIN: 'true',
  };
  const db = await mongoose.createConnection(env.MONGO_URI, { serverSelectionTimeoutMS: 5000 }).asPromise();
  let child;
  t.after(async () => {
    child?.kill();
    if (db.name === name) await db.dropDatabase();
    await db.close();
  });
  for (const file of ['seed.js', 'scripts/demo.js', 'scripts/demo.js'])
    execFileSync(process.execPath, [file], { env, cwd: root });
  child = fork('server.js', [], { cwd: root, silent: true, env });
  const origin = await new Promise((resolve, reject) => {
    child.stdout.on('data', (buf) => {
      const m = String(buf).match(/http:\/\/127.0.0.1:\d+/);
      if (m) resolve(m[0]);
    });
    child.once('exit', () => reject(Error('Server exited')));
  });
  async function request(token, path, body, expected) {
    const response = await fetch(origin + '/api/v1/' + path, {
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      method: body ? 'POST' : 'GET',
      body: JSON.stringify(body),
    });
    const data = await response.json();
    assert.ok(
      expected ? response.status === expected : response.ok,
      path + ' ' + response.status + ' ' + JSON.stringify(data).slice(0, 350),
    );
    return data;
  }
  const [admin, farmer, buyer, other] = await Promise.all(
    ['01911000001', '01711000001', '01811000001', '01811000002'].map(
      async (phone) => (await request('', 'auth/login', { phone })).token,
    ),
  );
  const check = { decision: 'Approved', grade: 'A' };
  await t.test('Haat permissions, config conflicts, farmer reports and visit cancellation', async () => {
    const d = await request(admin, 'haat');
    assert.equal(d.villages.length, 10);
    const settings = { group: 'rules', revision: d.revision, values: { factor: 1.3, minutes: 60 } };
    await request(farmer, 'haat/config', settings, 403);
    await request(buyer, 'haat', undefined, 403);
    await request(admin, 'haat/config', settings);
    await request(admin, 'haat/config', settings, 400);
    const date = new Date(d.today);
    date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 1) % 7));
    const report = {
      date: date.toISOString().slice(0, 10),
      market: 'm0',
      crop: 'Diamond Potato',
      grade: 'A',
      kg: 80,
      price: 100,
    };
    await request(farmer, 'haat/report', report);
    await request(farmer, 'haat/report', report, 400);
    const row = (await request(admin, 'haat')).reports[0];
    assert.ok(row.flagged);
    await request(admin, 'haat/review/' + row._id, { status: 'Rejected' });
    date.setUTCDate(date.getUTCDate() + 7);
    const plan = {
      ...report,
      date: date.toISOString().slice(0, 10),
      time: '08:00',
      village: 'v0',
      extra: 0,
      margin: 0,
      status: 'Confirmed',
    };
    await request(farmer, 'haat/visit', { ...plan, extra: 100 }, 400);
    await request(farmer, 'haat/visit', plan);
    const visit = (await request(farmer, 'haat')).visits[0];
    await request(farmer, 'haat/cancel/' + visit._id, {});
    assert.equal((await request(farmer, 'haat')).visits[0].status, 'Cancelled');
  });
  let path;
  await t.test('One receipt per locked sale, with correct farmer, fees and access', async () => {
    const body = {
      source: 'DEMO-RES1',
      market: 'm0',
      charges: 20,
      deductions: 15.5,
      note: 'Transport and handling',
      kg: 1,
    };
    await request(buyer, 'receipts', body, 403);
    const receipt = await request(admin, 'receipts', body, 201);
    assert.equal(receipt.payout, 7164.5);
    await request(admin, 'receipts', body, 409);
    assert.equal((await request(other, 'receipts')).rows.length, 0);
    path = 'receipts/' + receipt._id + '/';
    await request(farmer, path + 'decision', { decision: 'Confirmed' });
    await request(farmer, path + 'decision', { decision: 'Disputed', reason: 'Late' }, 409);
    const second = await request(admin, 'receipts', { source: 'DEMO-RES2' });
    await request(farmer, 'receipts/' + second._id + '/decision', {
      decision: 'Disputed',
      reason: 'Recheck weight',
    });
  });
  await t.test('Delivery OTP ownership, expiry, attempts, replay and photo evidence', async () => {
    const { code } = await request(admin, path + 'code', {});
    await request(other, path + 'deliver', { code }, 409);
    await db
      .collection('pricereceipts')
      .updateOne({ source: 'DEMO-RES1' }, { $set: { expires: new Date(0) } });
    await request(buyer, path + 'deliver', { code }, 409);
    const blocked = await request(admin, path + 'code', {});
    for (let i = 0; i < 5; i++) await request(buyer, path + 'deliver', { code: '000000' }, 409);
    await request(buyer, path + 'deliver', blocked, 409);
    const valid = await request(admin, path + 'code', {});
    await request(buyer, path + 'deliver', valid);
    await request(buyer, path + 'deliver', valid, 409);
    assert.equal((await request(admin, 'haat')).reports.filter((x) => x.status === 'Receipt').length, 1);
    const photo =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
    await request(buyer, path + 'dispute', {
      description: 'Crushed potatoes',
      photo,
      latitude: 23.7,
      longitude: 90.4,
    });
    const row = (await request(admin, 'receipts')).rows.find((r) => r.source === 'DEMO-RES1');
    assert.equal(row.complaint.photo, photo);
    assert.equal((await request(admin, 'haat')).reports.filter((x) => x.status === 'Receipt').length, 0);
    assert.ok(row.deliveredAt && row.complaint.recordedAt);
    assert.equal(
      (await request(farmer, 'receipts')).rows.some((r) => r.complaint),
      false,
    );
  });
  await t.test('Farmer pool, buyer reservation, approval, price lock and receipt eligibility', async () => {
    const listingId = (await request(admin, 'market/listings')).data.find(
      (l) => l.listing_id === 'DEMO-LIST00001',
    )._id;
    const options = 'buyer-demand-pools/available-listings';
    await request(buyer, options, undefined, 403);
    const rows = (await request(farmer, options)).data;
    assert.deepEqual(
      rows.map((row) => row._id),
      [listingId],
    );
    assert.equal(rows[0].initialBatch, undefined);
    assert.equal(rows[0].hubReview, 'Pending');
    const { pool } = await request(farmer, 'buyer-demand-pools', {
      listingId,
      targetPriceBdt: 70,
      deadline: new Date(Date.now() + 86400000),
    });
    assert.equal((await request(farmer, options)).data.length, 0);
    const body = { listingId, quantityKg: 1200, demandPoolId: pool._id };
    await request(buyer, 'buyer-reservations', body, 400);
    body.deliveryHubId = (await request(buyer, 'commerce/meta')).data.hubs[0]._id;
    await request(buyer, 'buyer-reservations', body);
    await request(admin, 'price-locks/' + pool._id + '/lock', {}, 409);
    await request(buyer, 'batches/DEMO-B1/inspections', check, 403);
    await request(admin, 'batches/DEMO-B1/inspections', check);
    await request(farmer, 'farmer-pool-confirmations/' + pool._id + '/confirm-farmer', {});
    await request(buyer, 'price-locks/' + pool._id + '/lock', {}, 403);
    await request(admin, 'price-locks/' + pool._id + '/lock', {});
    assert.ok((await request(admin, 'receipts')).pending.some((r) => r.kg === 1200 && r.rate === 70));
    assert.ok((await request(admin, 'receipts/freshness')).some((l) => l.locked && !l.suggested));
  });
  await t.test('Auction offer → inspection → uniform clearing → receipt', async () => {
    const common = {
      crop_id: 'DEMO-CROP00001',
      grade: 'A',
      quantity_kg: 600,
      delivery_window: 'WINDOW-2026-W2',
    };
    const { listing } = await request(farmer, 'auctions/listings', {
      ...common,
      farmer_id: 'DEMO-USER00001',
      hub_id: 'DEMO-HUB00003',
      asking_price_bdt: 69,
    });
    await request(buyer, 'auctions/orders', {
      ...common,
      buyer_id: 'DEMO-USER00004',
      hub_id: 'DEMO-HUB00001',
      bid_price_bdt: 75,
    });
    const input = { delivery_window: common.delivery_window };
    assert.equal(
      (await request(admin, 'auctions/clear', { ...input, dry_run: true })).audit.trades.length,
      0,
    );
    await request(admin, 'batches/' + listing.listing_id + '.1/inspections', check);
    const { audit } = await request(admin, 'auctions/clear', input);
    assert.equal(audit.trades.length, 1);
    const sale = (await request(admin, 'receipts')).pending.find((s) => s.listingId === listing.listing_id);
    assert.equal(sale.rate, audit.trades[0].clearing_price_bdt);
    assert.equal((await request(admin, 'receipts', { source: sale.source })).payout, 600 * sale.rate);
  });
  await t.test(
    'Freshness flags aging tomato, finds an affordable buyer and protects locked stock',
    async () => {
      await request(buyer, 'receipts/freshness', undefined, 403);
      const rows = await request(admin, 'receipts/freshness');
      const lot = rows.find((r) => r.listingId === 'DEMO-LIST00006');
      assert.equal(lot.status, 'Urgent');
      assert.equal(lot.suggested, 40);
      assert.match(lot.buyers[0], /25 kg/);
      assert.ok(rows.some((r) => r.locked && !r.suggested && !r.buyers));
    },
  );
  await t.test(
    'Scanner enforces roles, explicit consent, supported crops and private scan history',
    async () => {
      await request(buyer, 'crop-disease', undefined, 403);
      const status = await request(farmer, 'crop-disease');
      assert.equal(status.local, true);
      assert.equal(status.external, false);
      const photo =
        'data:image/jpeg;base64,' +
        (
          await require('sharp')({
            create: { width: 224, height: 224, channels: 3, background: '#617746' },
          })
            .jpeg()
            .toBuffer()
        ).toString('base64');
      const input = { provider: 'external', crop: 'Onion', photo };
      await request(farmer, 'crop-disease/detect', input, 400);
      await request(farmer, 'crop-disease/detect', { ...input, consent: true }, 503);
      await request(farmer, 'crop-disease/detect', { ...input, provider: 'local' }, 400);
      const uid = (await db.collection('users').findOne({ phone: '01711000001' }))._id;
      await db
        .collection('cropscans')
        .insertOne({
          owner: uid,
          crop: 'Tomato',
          provider: 'local',
          predictions: [{ label: 'Example', score: 0.2 }],
        });
      assert.equal((await request(farmer, 'crop-disease')).scans.length, 1);
      assert.equal((await request(admin, 'crop-disease')).scans.length, 0);
    },
  );
  await t.test('Retail checkout requires buyer handover and closed disputes for settlement', async () => {
    const listing = (await request(buyer, 'market/listings')).data.find(
      (r) => r.listing_id === 'DEMO-LIST00006',
    );
    const cart = await request(buyer, 'commerce/cart/items', { listingId: listing._id, quantity_kg: 1 });
    assert.equal((await request(other, 'commerce/cart?buyerId=' + cart.data.buyerId)).data.item_count, 0);
    const { order } = await request(buyer, 'commerce/checkout', {
      pickupHubId: listing.hub._id,
      payment_method: 'BKASH',
    });
    assert.equal(order.payment_status, 'PAID');
    const base = 'receipts/retail/' + order._id + '/';
    const settle = 'commerce/orders/' + order.order_id + '/settle';
    await request(admin, settle, {}, 409);
    await request(buyer, base + 'code', {}, 403);
    const otp = await request(admin, base + 'code', {});
    await request(other, base + 'deliver', otp, 409);
    await request(buyer, base + 'deliver', otp);
    await request(buyer, base + 'deliver', otp, 409);
    const row = (await request(buyer, 'receipts')).retail[0];
    assert.ok(row.deliveredAt && row.delivery_confirmed && !row.otpHash);
    await request(
      buyer,
      base + 'dispute',
      { description: 'Missing items', latitude: 100, longitude: 90 },
      400,
    );
    await request(buyer, base + 'dispute', { description: 'Missing items' });
    await request(admin, settle, {}, 409);
    await request(buyer, base + 'resolve', { resolution: 'Checked' }, 403);
    await request(admin, base + 'resolve', { resolution: 'Replacement accepted' });
    await request(admin, settle, {});
    const settled = (await request(buyer, 'receipts')).retail[0];
    assert.equal(settled.delivery_confirmed_at, row.deliveredAt);
    assert.equal(settled.settlement_status, 'SETTLED');
    assert.ok(settled.complaint.resolvedAt);
  });
});
