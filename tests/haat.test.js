const test = require('node:test');
const assert = require('node:assert/strict');
const { defaults, rank, priceFor } = require('../services/haat');
const c = defaults(),
  q = c.quotes[0],
  p = {
    date: '2026-12-12',
    time: '08:00',
    crop: 'Diamond Potato',
    grade: 'A',
    village: 'v0',
    target: 'm0',
    extra: 0,
    kg: 1000,
    margin: 0,
  };
test('Saturday demo switches markets and resets without changing prices', () => {
  const base = rank(c, p, [], [], 'me');
  assert.equal(base.pick, 'm0');
  assert.equal(base.rows[0].net, 48255);
  assert.equal(base.rows[0].vehicle, 'Pickup');
  const sim = rank(c, { ...p, extra: 3000 }, [], [], 'me');
  assert.equal(sim.pick, 'm1');
  assert.equal(sim.rows[0].net, 45113.1);
  assert.equal(sim.rows.find((r) => r.id === 'm0').predicted, 44);
  assert.equal(rank(c, p, [], [], 'me').rows[0].price, 50);
});
test('Schedule, travel time, vehicle capacity, grade and distance threshold', () => {
  assert.equal(rank(c, { ...p, time: '13:00' }, [], [], 'x').rows.length, 0);
  assert.equal(rank(c, { ...p, kg: 6000 }, [], [], 'x').pick, null);
  assert.equal(rank(c, { ...p, grade: 'B' }, [], [], 'x').pick, null);
  assert.equal(rank(c, { ...p, extra: 3000, margin: 4000 }, [], [], 'x').pick, 'm0');
  assert.equal(rank(c, { ...p, date: '2026-12-13' }, [], [], 'x').pick, 'm2');
});
test('One farmer does not count twice. Other visits are weighted and scoped to a session', () => {
  const visits = ['me', 'another', 'another2'].map((farmer) => ({
    ...p,
    farmer,
    status: 'Confirmed',
    market: 'm0',
  }));
  visits[2].date = '2026-12-13';
  assert.equal(rank(c, p, [], visits, 'me').rows[0].incoming, 800);
});
test('Receipt replaces self-report, late fallback, median filtering and weighting', () => {
  const events = [39, 41, 40, 100, 10].map((price, i) => ({
    ...p,
    market: 'm0',
    price,
    farmer: i,
    _id: i,
    status: 'Submitted',
    updatedAt: new Date(),
  }));
  const x = priceFor({ ...q, price: 40 }, events, p.date);
  assert.equal(x.price, 40);
  assert.deepEqual(x.flagged, ['3', '4']);
  const receipt = { ...events[0], status: 'Receipt', price: 36 };
  const y = priceFor(q, [events[0], receipt], p.date);
  assert.equal(y.price, 41.25);
  assert.equal(y.reports, 0);
  assert.equal(priceFor({ ...q, updated: 0 }, [receipt], '2026-12-13').price, 36);
  assert.equal(priceFor({ ...q, updated: 0 }, [], '2026-12-13').price, null);
});
