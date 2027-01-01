const { test } = require('node:test');
const assert = require('node:assert/strict');
const { defaults, rank } = require('../services/haat');
const { examples, isDemo } = require('../scripts/seed-haat');

test('HaatSathi examples use the normal ranking formula and Saturday schedule', () => {
  const { setup, visits } = examples('2026-12-28');
  assert.equal(visits[0].date, '2027-01-02');
  assert.equal(setup.quotes.length, 48);
  const trip = { village:'v0', grade:'A', time:'08:00', date:visits[0].date, margin:0, extra:0 };
  for (const [crop, expected] of Object.entries({
    'Red Tomato': ['m0','m1','m2'],
    'Diamond Potato': ['m0','m1','m2'],
    'Miniket Rice': ['m2','m1','m0'],
    'Deshi Onion': ['m1','m2','m0'],
  })) {
    const picks = [100,1000,2500].map(kg => rank(setup,{ ...trip,crop,kg },[],visits,1).pick);
    assert.deepEqual(picks, expected);
  }
});

test('The Haat demo recognizes untouched fixtures and protects edited settings', () => {
  const { setup } = examples();
  assert.ok(isDemo(defaults(),setup));
  assert.ok(isDemo(examples().setup,setup));
  assert.ok(!isDemo({ ...setup, revision: 1 },setup));
  const custom = defaults();
  custom.quotes[0].price++;
  assert.ok(!isDemo(custom,setup));
});
