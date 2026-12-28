// Each invocation owns a fresh local database. Only that exact database is removed.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fork, execFileSync } = require('node:child_process');
const { once } = require('node:events');
const { randomUUID, randomBytes } = require('node:crypto');
const path = require('node:path');
const http = require('node:http');
const mongoose = require('mongoose');
const root = path.resolve(__dirname, '..');

test('team workflows against real MongoDB', { timeout: 90000 }, async t => {
  const dbName = 'shashyasetu_test_' + randomUUID().replaceAll('-', '');
  const mongoPort = Number(process.env.TEST_MONGO_PORT || 27017);
  assert.ok(Number.isInteger(mongoPort) && mongoPort > 0 && mongoPort <= 65535);
  const uri = 'mongodb://127.0.0.1:' + mongoPort + '/' + dbName;
  const env = { ...process.env, REQUIRE_MANAGER_LOGIN:"false", MONGO_URI: uri, JWT_SECRET: randomBytes(32).toString('hex'), HISTORY_KEY: randomBytes(32).toString('hex'),
    HOST: '127.0.0.1', PORT: '0', LOCAL_DEMO_MANAGER: 'true', PUBLIC_APP_URL: 'http://192.168.1.42:5000' };
  const db = await mongoose.createConnection(uri, { serverSelectionTimeoutMS: 6000 }).asPromise();
  const batches = db.collection('deliverybatches');
  let child, origin, initial, marketListing, farmerToken;
  const run = (file, args = []) => execFileSync(process.execPath, [file, ...args], { cwd: root, env, timeout: 20000, stdio: 'pipe' });
  async function start() {
    child = fork(path.join(root, 'server.js'), [], { cwd: root, env, silent: true });
    origin = await new Promise((resolve, reject) => {
      let log = '';
      child.stdout.on('data', chunk => {
        log += chunk;
        const match = log.match(/Server running on (http:\/\/127\.0\.0\.1:\d+)\s/);
        if (match) resolve(match[1]);
      });
      child.stderr.on('data', chunk => { log += chunk; });
      child.once('exit', code => reject(new Error('Server exited ' + code + ': ' + log)));
      child.once('error', reject);
    });
  }
  async function stop() {
    if (!child || child.exitCode !== null || child.signalCode) return;
    const done = once(child, 'exit');
    child.kill();
    await done;
  }
  async function api(route, body, headers = {}) {
    const response = await fetch(origin + '/api/v1/' + route, body ? {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body),
    } : { headers });
    return { status: response.status, data: await response.json() };
  }
  t.after(async () => {
    await stop();
    if (db.name === dbName) await db.dropDatabase();
    await db.close();
  });

  await t.test('seed can run twice and keeps existing marketplace and Step 3 records', async () => {
    await db.collection('batches').insertOne({ _id: 'T-101', inspections: [{ note: 'older Step 3 history' }] });
    run('seed.js');
    const before = await db.collection('croplistings').find().sort({ _id: 1 }).toArray();
    assert.equal(before.length, 5);
    run('seed.js');
    assert.deepEqual(await db.collection('croplistings').find().sort({ _id: 1 }).toArray(), before);
    assert.equal(await batches.countDocuments(), 2);
    assert.equal((await db.collection('batches').findOne({ _id: 'T-101' })).inspections[0].note, 'older Step 3 history');
  });
  await start();
  const route = 'batches/T-101';
  const approve = { grade: 'B', decision: 'Approved', note: 'A few tomatoes are bruised.' };
  const reject = { grade: 'C', decision: 'Rejected', note: 'Bruising on second check.' };
  await t.test('marketplace and both physical deliveries share database references', async () => {
    const { data: rows } = await api('market/listings');
    const { data: { batch, manager, publicOrigin } } = await api(route);
    const other = (await api('batches/T-102')).data.batch;
    marketListing = rows.data.find(row => row._id === batch.listing);
    farmerToken = (await api('auth/login', { phone: marketListing.farmer.phone })).data.token;
    assert.ok(rows.data.every(row => row.hubReview === 'Pending' && !('initialBatch' in row)));
    assert.equal(marketListing.farmer._id, batch.farmer);
    assert.equal(marketListing.crop._id, batch.crop);
    assert.equal(marketListing.hub._id, batch.hub);
    assert.equal(batch.listing, other.listing);
    assert.deepEqual([batch.quantityKg, other.quantityKg], [60, 35]);
    assert.equal(manager, 'Mina');
    assert.equal(publicOrigin, env.PUBLIC_APP_URL);
    assert.equal((await api('market/benchmarks')).data.count, 0);
    assert.equal((await api(route + '/verify')).data.valid, true);
  });
  await t.test('only a hub publication can create a visible crop-grade benchmark', async () => {
    const endpoint = 'market/benchmarks';
    const base = { cropId: marketListing.crop._id, grade: 'A', benchmark_price_bdt: 50 };
    const collection = db.collection('marketbenchmarks');
    assert.equal(await collection.countDocuments(), 0);
    const old = { benchmark_id: 'DEMO-BMK00001', crop: new mongoose.Types.ObjectId(base.cropId),
      grade: 'A', benchmark_price_bdt: 999, source: 'Old sample', recorded_date: new Date('2099-01-01') };
    await collection.insertOne(old);
    assert.equal((await api(endpoint)).data.count, 0);
    const market = 'market/listings?search=' + marketListing.listing_id;
    assert.equal((await api(market)).data.data[0].benchmark.fairness_tag, 'NO_BENCHMARK');
    assert.equal((await api(endpoint, base, { Origin: 'http://example.invalid' })).status, 403);
    const manager = await db.collection('users').findOne({ user_id: 'DEMO-MINA' });
    await db.collection('users').updateOne({ _id: manager._id }, { $set: { role: 'FARMER' } });
    assert.equal((await api(endpoint, { ...base, publishedBy: manager._id })).status, 403);
    await db.collection('users').updateOne({ _id: manager._id }, { $set: { role: 'HUB_MANAGER' } });
    for (const patch of [{ cropId: 'invalid' }, { cropId: new mongoose.Types.ObjectId().toString() },
      { grade: 'D' }, { benchmark_price_bdt: 0 }, { benchmark_price_bdt: -3 },
      { benchmark_price_bdt: 'NaN' }, { benchmark_price_bdt: 2.345 }, { benchmark_price_bdt: true }]) {
      assert.equal((await api(endpoint, { ...base, ...patch })).status, 400);
    }
    assert.equal((await api(endpoint, base)).status, 201);
    assert.equal((await api(market)).data.data[0].benchmark.benchmark_price_bdt, 50);
    assert.equal((await api(endpoint, { ...base, grade: 'B', benchmark_price_bdt: 41.25 })).status, 201);
    const other = (await api('market/meta')).data.data.crops.find(c => c._id !== base.cropId);
    assert.equal((await api(endpoint, { ...base, cropId: other._id, benchmark_price_bdt: 28 })).status, 201);
    const updated = await api(endpoint, { ...base, benchmark_price_bdt: '55.00', source: 'Manager reference',
      publishedBy: 'spoofed', recorded_date: '2000-01-01' });
    assert.equal(updated.status, 201);
    assert.equal(updated.data.data.publishedBy, manager._id.toString());
    assert.equal(updated.data.data.source, 'Manager reference');
    run('seed.js'); await stop(); await start();
    const live = (await api(endpoint)).data.data;
    assert.equal(live.length, 3);
    assert.equal(live.find(b => b.crop._id === base.cropId && b.grade === 'B').benchmark_price_bdt, 41.25);
    assert.equal(live.find(b => b.crop._id === other._id && b.grade === 'A').benchmark_price_bdt, 28);
    assert.equal((await api(market)).data.data[0].benchmark.benchmark_price_bdt, 55);
    assert.equal(await collection.countDocuments({ _id: old._id }), 1);
  });
  await t.test('remote QR viewer is read-only and bad grades or notes are refused', async () => {
    // Send the LAN Host as it would appear when a QR viewer follows the link.
    function phoneRequest(suffix, body) {
      return new Promise((resolve, reject) => {
        const req = http.request(origin + '/api/v1/' + route + suffix, {
          method: body ? 'POST' : 'GET', headers: { Host: '192.168.1.42:5000', 'Content-Type': 'application/json' },
        }, async res => {
          let text = '';
          for await (const chunk of res) text += chunk;
          resolve({ status: res.statusCode, data: JSON.parse(text) });
        });
        req.on('error', reject);
        req.end(body && JSON.stringify(body));
      });
    }
    assert.equal((await phoneRequest('')).data.manager, null);
    assert.equal((await phoneRequest('/inspections', approve)).status, 403);
    assert.equal((await api(route + '/inspections', approve, { Origin: 'http://example.invalid' })).status, 403);
    assert.equal((await api(route + '/inspections', { ...approve, grade: 'X' })).status, 400);
    assert.equal((await api(route + '/inspections', { ...approve, note: 'x'.repeat(501) })).status, 400);
  });
  await t.test('simultaneous initial approvals save once with server identity and time', async () => {
    const startMs = Date.now();
    const body = { ...approve, managerId: 'ignored', inspectedAt: '2000-01-01' };
    const attempts = await Promise.all([api(route + '/inspections', body), api(route + '/inspections', body)]);
    assert.deepEqual(attempts.map(a => a.status).sort(), [201,409]);
    const entries = attempts.find(a => a.status === 201).data.inspections;
    assert.equal(entries.length, 1);
    initial = entries[0];
    assert.equal(initial.grade, 'B');
    assert.equal(initial.managerId, 'DEMO-MINA');
    assert.ok(Date.parse(initial.inspectedAt) >= startMs && Date.parse(initial.inspectedAt) <= Date.now());
  });
  await t.test('reject another delivery with an empty note and keep listing grade', async () => {
    // T-101 is approved, but the second delivery is still waiting.
    const search = 'market/listings?search=' + marketListing.listing_id;
    assert.equal((await api(search)).data.data[0].hubReview, 'Pending');
    const result = await api('batches/T-102/inspections', { grade: 'C', decision: 'Rejected' });
    assert.equal(result.status, 201);
    assert.equal(result.data.inspections[0].note, '');
    assert.equal((await api(search)).data.count, 0);
    assert.equal((await db.collection('croplistings').findOne({ listing_id: marketListing.listing_id })).grade, 'A');
  });
  await t.test('fresh GET and full server restart return the same saved results', async () => {
    assert.deepEqual((await api(route)).data.batch.inspections, [initial]);
    await stop(); await start();
    assert.deepEqual((await api(route)).data.batch.inspections, [initial]);
    assert.equal((await api('batches/T-102')).data.batch.inspections[0].decision, 'Rejected');
    assert.equal((await api(route + '/verify')).data.valid, true);
  });
  await t.test('correction appends once, preserves original and verifies in order', async () => {
    assert.equal((await api(route + '/corrections', { ...reject, note: '', revision: 1 })).status, 400);
    const attempts = await Promise.all([1,2].map(() => api(route + '/corrections', { ...reject, revision: 1 })));
    assert.deepEqual(attempts.map(a => a.status).sort(), [201,409]);
    const { data: { batch, valid } } = await api(route + '/verify');
    assert.equal(valid, true);
    assert.deepEqual(batch.inspections[0], initial);
    assert.equal(batch.inspections[1].kind, 'Correction');
    assert.equal(batch.inspections[1].decision, 'Rejected');
    assert.equal(batch.advertisedGrade, 'A');
    run('seed.js');
    assert.deepEqual((await api(route)).data.batch, batch);
  });
  await t.test('safe tamper demo detects altered note, missing tail and edited receipt', async () => {
    const saved = await batches.findOne({ _id: 'T-101' });
    for (const patch of [{ $set: { 'inspections.0.note': 'edited outside app' } },
      { $pop: { inspections: 1 } }, { $set: { quantityKg: 500 } }]) {
      await batches.updateOne({ _id: saved._id }, patch);
      assert.equal((await api(route + '/verify')).data.valid, false);
      assert.equal((await api(route + '/corrections', { ...approve, revision: 2 })).status, 409);
      await batches.replaceOne({ _id: saved._id }, saved);
    }
    assert.equal((await api(route + '/verify')).data.valid, true);
  });
  await t.test('a new listing can receive a separate delivery and retry safely', async () => {
    const listing = await api('market/listings', { farmerId: marketListing.farmer._id, cropId: marketListing.crop._id,
      hubId: marketListing.hub._id, grade: 'B', quantity_kg: 100, asking_price_bdt: 50 }, { Authorization: 'Bearer ' + farmerToken });
    assert.equal(listing.status, 201);
    const args = ['DEMO-NEW-1', listing.data.data.listing_id, '15'];
    run('scripts/receive.js', args); run('scripts/receive.js', args);
    const batch = (await api('batches/DEMO-NEW-1')).data.batch;
    assert.equal(batch.listing, listing.data.data._id);
    assert.equal(batch.advertisedGrade, 'B');
    assert.equal(batch.quantityKg, 15);
    assert.equal((await api('batches')).data.length, 4);
    const search = 'market/listings?search=' + batch.listingId;
    assert.equal((await api('batches/DEMO-NEW-1/inspections', approve)).status, 201);
    assert.equal((await api(search)).data.data[0].hubReview, 'Pending');
    assert.equal((await api('batches/' + listing.data.data.batchId + '/inspections', approve)).status, 201);
    assert.equal((await api(search)).data.data[0].hubReview, 'Approved');
    // A new delivery must be reviewed even when earlier ones were approved.
    run('scripts/receive.js', ['DEMO-NEW-2', batch.listingId, '10']);
    assert.equal((await api(search)).data.data[0].hubReview, 'Pending');
  });
  await t.test('farmer registration, lookup, duplicate phone and farmer-to-buyer listing', async () => {
    const profile = { name: 'Farmer Integration', phone: '01700001122', district: 'Dhaka', village: 'Dohar', registration_method: 'TYPED' };
    assert.equal((await api('farmers/check/' + profile.phone)).status, 404);
    const registration = await api('farmers/register', profile);
    assert.equal(registration.status, 201);
    const farmer = registration.data.data;
    assert.equal(farmer.role, 'FARMER');
    assert.equal(farmer.village, profile.village);
    assert.equal((await api('farmers/register', profile)).status, 409);
    assert.equal((await api('farmers/check/' + profile.phone)).data.data._id, farmer._id);
    const farmerLogin = await api('auth/login', { phone: profile.phone });
    const listing = await api('market/listings', { farmerId: farmer._id, cropId: marketListing.crop._id,
      hubId: marketListing.hub._id, grade: 'A', quantity_kg: 74.648, asking_price_bdt: 44 }, { Authorization: 'Bearer ' + farmerLogin.data.token });
    assert.equal(listing.status, 201);
    const result = await api('market/listings?search=Farmer%20Integration&grade=A&category=Vegetable&district=Dhaka');
    assert.equal(result.data.count, 1);
    const row = result.data.data[0];
    assert.equal(row.farmer._id, farmer._id);
    assert.equal(row.hubReview, 'Pending');
    assert.equal(row.available_kg, 74.648);
    assert.equal(row.benchmark.benchmark_price_bdt, 55);
    assert.equal(row.benchmark.diff_pct, -20);
    assert.equal(row.benchmark.fairness_tag, 'BELOW_BENCHMARK');
    const id = listing.data.data.batchId;
    const path = 'batches/' + id;
    assert.equal(id, row.listing_id + '.1');
    const queued = (await api('batches')).data.filter(b => b.listingId === row.listing_id);
    assert.equal(queued.length, 1);
    assert.equal(queued[0].status, 'Awaiting inspection');
    assert.equal(queued[0].quantityKg, 74.648);
    assert.equal((await api(path + '/verify')).data.valid, true);
    const body = { grade: 'B', decision: 'Approved', note: 'Sample inspection.' };
    const attempts = await Promise.all([api(path + '/inspections', body), api(path + '/inspections', body)]);
    assert.deepEqual(attempts.map(r => r.status).sort(), [201,409]);
    const inspected = attempts.find(r => r.status === 201);
    assert.equal(inspected.data.farmer, farmer._id);
    assert.equal(inspected.data.advertisedGrade, 'A');
    assert.equal(inspected.data.inspections[0].grade, 'B');
    const search = 'market/listings?search=' + row.listing_id;
    const stored = db.collection('croplistings');
    assert.equal((await api(search)).data.data[0].hubReview, 'Approved');
    await stored.updateOne({ listing_id: row.listing_id }, { $set: { status: 'SOLD_OUT' } });
    assert.equal((await api(search)).data.count, 0);
    await stored.updateOne({ listing_id: row.listing_id }, { $set: { status: 'AVAILABLE', 'initialBatch.inspections.0.note': 'Changed' } });
    assert.equal((await api(search)).data.count, 0);
    await stored.updateOne({ listing_id: row.listing_id }, { $set: { 'initialBatch.inspections.0.note': body.note } });
    assert.equal((await api(search)).data.data[0].hubReview, 'Approved');
    const corrected = await api(path + '/corrections', { grade: 'C', decision: 'Rejected', note: 'Rechecked crop', revision: 1 });
    assert.equal(corrected.status, 201);
    await stop(); await start();
    assert.equal((await api(path + '/verify')).data.valid, true);
    assert.equal((await api(path)).data.batch.inspections.length, 2);
    assert.equal((await api('batches')).data.find(b => b.id === id).status, 'Rejected');
    assert.equal((await api(search)).data.count, 0);
    assert.equal((await api(path + '/corrections', { ...approve, revision: 2 })).status, 201);
    run('seed.js');
    assert.equal((await api(search)).data.count, 0);
    assert.equal((await api(path + '/verify')).data.valid, true);
    assert.deepEqual((await api(path)).data.batch.inspections.map(e => e.decision), ['Approved', 'Rejected', 'Approved']);
    assert.match(run('scripts/check-db.js').toString(), /Mismatches: 0/);
    await db.collection('croplistings').updateOne({ listing_id: row.listing_id }, { $set: { 'initialBatch.inspections.0.note': 'Edited' } });
    assert.equal((await api(path + '/verify')).data.valid, false);
    assert.throws(() => run('scripts/check-db.js'), error => error.status === 1 && error.stdout.toString().includes('Mismatches: 1'));
    assert.equal((await api('market/listings?search=' + row.listing_id)).data.count, 0);
    await db.collection('croplistings').updateOne({ listing_id: row.listing_id }, { $set: { status: 'SOLD_OUT', available_kg: 0 } });
    assert.equal((await api('market/listings?search=Farmer%20Integration')).data.count, 0);
  });
});
