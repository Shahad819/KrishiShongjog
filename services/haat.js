const { Config } = require('../models/Haat');
const round = (n) => Math.round(n * 100) / 100;
const localDay = (date = new Date()) => new Date(+new Date(date) + 21600000).toISOString().slice(0, 10);
const weekday = (d) => new Date(d + 'T00:00:00Z').getUTCDay();
const minutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const weights = { Tentative: 0.3, Confirmed: 0.8, Departed: 1, Cancelled: 0 };
function defaults() {
  const villages = [
    ['Mahasthan', 24.96, 89.34],
    ['Shibganj', 25.0, 89.32],
    ['Mokamtala', 25.04, 89.37],
    ['Kahaloo', 24.84, 89.27],
    ['Namuja', 24.955, 89.295],
    ['Gokul', 24.92, 89.34],
    ['Lahiri Para', 24.935, 89.39],
    ['Nishindara', 24.86, 89.36],
    ['Raynagar', 24.985, 89.35],
    ['Bihar', 24.985, 89.28],
  ].map(([name, lat, lon], i) => ({ name, lat, lon, district: 'Bogura', id: 'v' + i }));
  const markets = [
    ['Mahasthan Haat', 24.965, 89.35, [6, 2, 4]],
    ['Shibganj Haat', 25.01, 89.31, [6, 1, 3]],
    ['Mokamtala Haat', 25.05, 89.375, [6, 0, 5]],
    ['Gokul Haat', 24.925, 89.344, [5]],
  ].map(([name, lat, lon, days], i) => ({
    id: 'm' + i,
    name,
    lat,
    lon,
    days,
    open: '06:00',
    close: '14:00',
    commission: 2,
    fee: 200,
  }));
  const vehicles = [
    ['Van', 200, 50, 8, 10],
    ['Auto', 400, 100, 15, 20],
    ['Pickup', 1000, 500, 30, 35],
    ['Mini truck', 3000, 1000, 45, 40],
    ['Truck', 5000, 1500, 60, 40],
  ].map(([name, capacity, base, rate, speed], i) => ({
    id: 't' + i,
    name,
    capacity,
    base,
    rate,
    speed,
  }));
  const quotes = [];
  for (const [crop, price, k] of [
    ['Diamond Potato', 50, 0.3],
    ['Red Tomato', 56, 0.5],
    ['Miniket Rice', 70, 0.15],
    ['Deshi Onion', 88, 0.35],
  ])
    markets.forEach((m, i) =>
      quotes.push({
        id: 'q' + quotes.length,
        market: m.id,
        crop,
        grade: 'A',
        price: price - [0, 3, 5, 2][i],
        demand: i ? 8000 : 5000,
        supply: 3000,
        k,
        source: 'Demo quotation',
        updated: Date.now(),
      }),
    );
  return { villages, markets, vehicles, quotes, factor: 1.3, minutes: 60, revision: 0 };
}
async function settings() {
  return Config.findOneAndUpdate(
    { _id: 'main' },
    { $setOnInsert: defaults() },
    { upsert: true, returnDocument: 'after' },
  ).lean();
}
function distance(a, b) {
  const r = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * r) / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}
function median(arr) {
  const a = arr.slice().sort((x, y) => x - y);
  return (a[Math.floor((a.length - 1) / 2)] + a[Math.floor(a.length / 2)]) / 2;
}
// Independent farmers get one vote per session. A completed receipt supersedes self-reporting.
function priceFor(q, events, date) {
  const scoped = events.filter(
    (e) =>
      e.market === q.market &&
      e.crop === q.crop &&
      e.grade === q.grade &&
      e.date <= date &&
      e.status !== 'Rejected',
  );
  const dates = [...new Set([date, ...scoped.map((e) => e.date)])].sort().reverse();
  for (const day of dates) {
    const rows = scoped.filter((e) => e.date === day);
    const receipts = rows.filter((e) => e.status === 'Receipt');
    const candidates = rows.filter(
      (e) => e.status !== 'Receipt' && !receipts.some((r) => String(r.farmer) === String(e.farmer)),
    );
    const prices = [...receipts, ...candidates].map((e) => e.price);
    const center = prices.length >= 3 ? median(prices) : q.price;
    const flagged = candidates.filter(
      (e) => e.status !== 'Approved' && Math.abs(e.price - center) > center * 0.2,
    );
    const used = [...receipts, ...candidates.filter((e) => !flagged.includes(e))];
    const quoteAge = (Date.now() - q.updated) / 86400000;
    if (day !== date && (quoteAge <= 7 || Date.parse(date) - Date.parse(day) > 7 * 86400000)) break;
    if (!used.length && quoteAge > 7) continue;
    let sum = quoteAge <= 7 ? q.price * 3 : 0,
      total = quoteAge <= 7 ? 3 : 0;
    for (const e of used) {
      const w = e.status === 'Receipt' ? 5 : e.status === 'Approved' && e.evidence ? 3 : 1;
      sum += w * e.price;
      total += w;
    }
    if (total)
      return {
        price: round(sum / total),
        reports: used.length - receipts.length,
        receipts: receipts.length,
        flagged: flagged.map((e) => String(e._id)),
        confidence:
          day !== date
            ? 'Low'
            : receipts.length || used.length >= 3
              ? 'High'
              : used.length
                ? 'Medium'
                : 'Low',
        source:
          day !== date
            ? 'Historical ' + day
            : used.length
              ? quoteAge <= 7
                ? 'Quote + session records'
                : 'Session records'
              : q.source,
        updated: Math.max(quoteAge <= 7 ? q.updated : 0, ...used.map((e) => +new Date(e.updatedAt))),
      };
  }
  return { price: null, flagged: [], source: 'No recent data' };
}
function rank(c, p, events, visits, farmer) {
  const skipped = [],
    rows = [];
  for (const m of c.markets) {
    const skip = (reason) => skipped.push({ name: m.name, reason });
    if (!m.days.includes(weekday(p.date))) {
      skip('Closed on this weekday');
      continue;
    }
    const q = c.quotes.find((x) => x.market === m.id && x.crop === p.crop && x.grade === p.grade);
    if (!q) {
      skip('No matching crop and grade');
      continue;
    }
    const info = priceFor(q, events, p.date);
    if (!info.price) {
      skip('Price expired or unavailable');
      continue;
    }
    const km = round(
      distance(
        c.villages.find((v) => v.id === p.village),
        m,
      ) * c.factor,
    );
    const options = c.vehicles
      .filter((v) => v.capacity >= p.kg)
      .map((v) => ({
        vehicle: v.name,
        arrival: minutes(p.time) + Math.ceil((km * 60) / v.speed),
        transport: round(v.base + km * v.rate),
      }))
      .filter((o) => Math.max(o.arrival, minutes(m.open)) + c.minutes <= minutes(m.close))
      .sort((a, b) => a.transport - b.transport);
    if (!options.length) {
      skip('No single vehicle fits the load and selling window');
      continue;
    }
    const best = options[0];
    const incoming = visits
      .filter(
        (v) =>
          v.date === p.date &&
          v.crop === p.crop &&
          v.grade === p.grade &&
          v.market === m.id &&
          String(v.farmer) !== String(farmer),
      )
      .reduce((s, v) => s + v.kg * weights[v.status], 0);
    const simulated = m.id === p.target ? p.extra : 0;
    const supply = round(q.supply + incoming + p.kg + simulated);
    const load = supply / q.demand;
    const reduction = Math.min(0.4, q.k * Math.max(0, load - 1));
    const predicted = round(info.price * (1 - reduction));
    const gross = round(predicted * p.kg),
      commission = round((gross * m.commission) / 100);
    const net = round(gross - commission - m.fee - best.transport);
    rows.push({
      ...info,
      flagged: info.flagged.length,
      id: m.id,
      name: m.name,
      km,
      ...best,
      incoming: round(incoming),
      simulated,
      supply,
      demand: q.demand,
      load: round(load * 100),
      cut: round(reduction * 100),
      predicted,
      gross,
      commission,
      fee: m.fee,
      net,
      close: m.close,
      open: m.open,
    });
  }
  rows.sort((a, b) => b.net - a.net || a.km - b.km);
  const eligible = rows.filter((r) => r.net > 0 && r.net >= rows[0].net - p.margin);
  return { rows, skipped, pick: eligible.sort((a, b) => a.km - b.km || b.net - a.net)[0]?.id || null };
}
module.exports = { rank, priceFor, settings, defaults, localDay, weekday, minutes, weights };
