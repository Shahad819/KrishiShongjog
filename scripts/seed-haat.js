// HaatSathi fixtures for the existing demo setup. Never runs at server startup.
const { isDeepStrictEqual } = require('node:util');
const { defaults, localDay } = require('../services/haat');
const { Config, Visit } = require('../models/Haat');
const User = require('../models/User');

// Each tuple is [price per kg, kg already on the market, kg of buyer demand].
// Rankings are computed by the same service used for normal farmer searches.
const prices = {
  'Red Tomato':     { m0:[56,3000,5000], m1:[53,6000,7000], m2:[51,3000,8000], m3:[54,3500,5000] },
  'Diamond Potato': { m0:[50,3000,5000], m1:[47,6000,7000], m2:[45,3000,8000], m3:[48,2400,5500] },
  'Miniket Rice':   { m0:[69,2100,7000], m1:[71,3200,4000], m2:[73,2900,3000], m3:[72,3800,6000] },
  'Deshi Onion':    { m0:[86,3000,8500], m1:[91,3600,4000], m2:[89,5000,6000], m3:[88,3000,5000] },
};

function examples(today = localDay()) {
  const setup = defaults();
  const quotes = setup.quotes.map(q => {
    const [price, supply, demand] = prices[q.crop][q.market];
    return { ...q, price, supply, demand, source: 'HaatSathi demo' };
  });
  const gradeA = [...quotes];
  for (const grade of ['B', 'C']) {
    for (const q of gradeA) {
      quotes.push({
        ...q, id: q.id + grade, grade, price: q.price - (grade === 'B' ? 5 : 10),
        supply: Math.round(q.demand * (grade === 'B' ? 0.7 : 0.45)),
      });
    }
  }
  const visits = [];
  const days = 6 - new Date(today).getUTCDay();
  for (let week = 0; week < 4; week++) {
    const date = new Date(Date.parse(today) + (days + 7 * week) * 86400000).toISOString().slice(0, 10);
    function add(farmer, market, crop, kg, status = 'Confirmed', grade = 'A') {
      visits.push({ date, farmer, market, crop, grade, kg, status });
    }
    add(2, 'm0', 'Diamond Potato', 1500);
    add(3, 'm0', 'Diamond Potato', 1500);
    add(2, 'm0', 'Red Tomato', 1300);
    add(3, 'm0', 'Red Tomato', 1100);
    add(2, 'm1', 'Deshi Onion', 800, 'Tentative');
    add(3, 'm0', 'Miniket Rice', 1200);
    add(2, 'm2', 'Diamond Potato', 600, 'Tentative', 'B');
  }
  return { setup: { ...setup, quotes }, visits };
}

// Compare every setting except the generated quotation timestamps. Custom
// prices, edited markets and admin-managed revisions must survive reseeding.
function isDemo(config, candidate) {
  const normalize = ({ quotes, markets, villages, vehicles, factor, minutes }) => ({
    quotes: quotes.map(q => ({ ...q, updated: 0 })), markets, villages, vehicles, factor, minutes,
  });
  if (config.revision !== 0 || !Array.isArray(config.quotes)) return false;
  const actual = normalize(config);
  return [candidate, defaults()].some(expected => isDeepStrictEqual(actual, normalize(expected)));
}

async function seedHaat() {
  const ids = {};
  for (const n of [2, 3]) {
    const farmer = await User.findOne({
      user_id: 'DEMO-USER0000' + n, phone: '0171100000' + n, role: 'FARMER',
    }).select('_id').lean();
    if (!farmer) {
      console.log('HaatSathi sample visits skipped. Original demo farmers not found.');
      return;
    }
    ids[n] = farmer._id;
  }
  const { setup, visits } = examples();
  const existing = await Config.findById('main').lean();
  if (existing && !isDemo(existing, setup)) {
    console.log('HaatSathi samples skipped. Existing custom settings were preserved.');
    return;
  }
  if (existing) {
    const result = await Config.updateOne(
      { _id: 'main', revision: 0, quotes: existing.quotes },
      { $set: { quotes: setup.quotes } },
    );
    if (!result.matchedCount) throw Error('Market settings changed. Run the sample setup again.');
  } else {
    await Config.create({ _id: 'main', ...setup });
  }
  await Visit.init();
  for (const { date, farmer, market, crop, grade, kg, status } of visits) {
    const key = { date, farmer: ids[farmer], crop, grade };
    await Visit.updateOne(key, { $setOnInsert: { ...key, market, kg, status } },
      { upsert: true, timestamps: false });
  }
  console.log('HaatSathi sample prices and visits available from Saturday ' + visits[0].date);
}

if (require.main === module) {
  require('dotenv').config({ quiet: true });
  require('../config/db')().then(seedHaat).catch(e => {
    console.error('HaatSathi setup failed:', e.message);
    process.exitCode = 1;
  }).finally(() => require('mongoose').disconnect());
}
module.exports = { examples, isDemo, seedHaat };
