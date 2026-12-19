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
  const env = { ...process.env, MONGO_URI: uri, HISTORY_KEY: randomBytes(32).toString('hex'),
    HOST: '127.0.0.1', PORT: '0', LOCAL_DEMO_MANAGER: 'true', PUBLIC_APP_URL: 'http://192.168.1.42:5000' };
  const db = await mongoose.createConnection(uri, { serverSelectionTimeoutMS: 6000 }).asPromise();
  const batches = db.collection('deliverybatches');
  let child, origin, initial, marketListing;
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
    assert.equal(marketListing.farmer._id, batch.farmer);
    assert.equal(marketListing.crop._id, batch.crop);
    assert.equal(marketListing.hub._id, batch.hub);
    assert.equal(batch.listing, other.listing);
    assert.deepEqual([batch.quantityKg, other.quantityKg], [60, 35]);
    assert.equal(manager, 'Mina');
    assert.equal(publicOrigin, env.PUBLIC_APP_URL);
    assert.equal((await api('market/benchmarks')).data.count, 6);
    assert.equal((await api(route + '/verify')).data.valid, true);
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
    const result = await api('batches/T-102/inspections', { grade: 'C', decision: 'Rejected' });
    assert.equal(result.status, 201);
    assert.equal(result.data.inspections[0].note, '');
    assert.equal((await api('market/listings')).data.data.find(row => row._id === marketListing._id).grade, 'A');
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
      hubId: marketListing.hub._id, grade: 'B', quantity_kg: 100, asking_price_bdt: 50 });
    assert.equal(listing.status, 201);
    const args = ['DEMO-NEW-1', listing.data.data.listing_id, '15'];
    run('scripts/receive.js', args); run('scripts/receive.js', args);
    const batch = (await api('batches/DEMO-NEW-1')).data.batch;
    assert.equal(batch.listing, listing.data.data._id);
    assert.equal(batch.advertisedGrade, 'B');
    assert.equal(batch.quantityKg, 15);
    assert.equal((await api('batches')).data.length, 3);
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
    const listing = await api('market/listings', { farmerId: farmer._id, cropId: marketListing.crop._id,
      hubId: marketListing.hub._id, grade: 'A', quantity_kg: 74.648, asking_price_bdt: 44 });
    assert.equal(listing.status, 201);
    const result = await api('market/listings?search=Farmer%20Integration&grade=A&category=Vegetable&district=Dhaka');
    assert.equal(result.data.count, 1);
    const row = result.data.data[0];
    assert.equal(row.farmer._id, farmer._id);
    assert.equal(row.available_kg, 74.648);
    assert.equal(row.benchmark.benchmark_price_bdt, 55);
    assert.equal(row.benchmark.diff_pct, -20);
    assert.equal(row.benchmark.fairness_tag, 'BELOW_BENCHMARK');
    run('scripts/receive.js', ['QA-FARM-1', row.listing_id, '25']);
    const inspected = await api('batches/QA-FARM-1/inspections', { grade: 'B', decision: 'Approved', note: 'Sample inspection.' });
    assert.equal(inspected.status, 201);
    assert.equal(inspected.data.farmer, farmer._id);
    assert.equal(inspected.data.advertisedGrade, 'A');
    assert.equal(inspected.data.inspections[0].grade, 'B');
    assert.equal((await api('batches/QA-FARM-1/verify')).data.valid, true);
    assert.equal((await api('market/listings?search=' + row.listing_id)).data.count, 1);
    await db.collection('croplistings').updateOne({ listing_id: row.listing_id }, { $set: { status: 'SOLD_OUT', available_kg: 0 } });
    assert.equal((await api('market/listings?search=Farmer%20Integration')).data.count, 0);
  });
});
