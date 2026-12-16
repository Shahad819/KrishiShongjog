const { Config, Report, Visit } = require('../models/Haat');
const Receipt = require('../models/PriceReceipt');
const Crop = require('../models/Crop');
const Listing = require('../models/CropListing');
const { rank, settings, priceFor, localDay, weekday, minutes, weights } = require('../services/haat');
const { randomUUID } = require('crypto');
function ok(test, message = 'Check the submitted values.') {
  if (!test) throw Object.assign(Error(message), { statusCode: 400 });
}
function num(x, min = 0, max = 1e7) {
  ok(Number.isFinite(x) && x >= min && x <= max);
  return x;
}
function label(x) {
  ok(
    typeof x === 'string' && x.trim().length && x.length <= 100 && !/[\u0980-\u09ff]/.test(x),
    'Use an English name or source label.',
  );
  return x.trim();
}
const clock = (t) => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
function validDate(d) {
  ok(
    typeof d === 'string' &&
      /^\d{4}-\d\d-\d\d$/.test(d) &&
      Number.isFinite(Date.parse(d)) &&
      new Date(d).toISOString().slice(0, 10) === d,
    'Invalid session date.',
  );
}
async function cropCheck(p) {
  ok(
    ['A', 'B', 'C'].includes(p.grade) &&
      typeof p.crop === 'string' &&
      (await Crop.exists({ name: p.crop })),
    'Select a valid crop and grade.',
  );
}
async function observations() {
  const reports = await Report.find().select('-photo').lean();
  const receipts = await Receipt.find({
    market: { $ne: null },
    decision: 'Confirmed',
    deliveredAt: { $ne: null },
    complaint: null,
  }).lean();
  return reports.concat(
    receipts.map((r) => ({
      market: r.market,
      farmer: r.farmer,
      crop: r.crop,
      grade: r.grade,
      price: r.rate,
      kg: r.kg,
      status: 'Receipt',
      date: localDay(r.deliveredAt),
      updatedAt: r.updatedAt,
      _id: r._id,
    })),
  );
}
exports.load = async (req, res) => {
  const c = await settings(),
    admin = req.user.role === 'ADMIN';
  const crops = await Crop.distinct('name');
  const listings = admin
    ? []
    : await Listing.find({ farmer: req.user._id, status: 'AVAILABLE', available_kg: { $gt: 0 } })
        .populate('crop', 'name')
        .lean();
  const events = await observations();
  const reports = events
    .filter((e) => admin || String(e.farmer) === String(req.user._id))
    .map((e) => {
      const q = c.quotes.find((x) => x.crop === e.crop && x.grade === e.grade && x.market === e.market);
      return {
        ...e,
        farmer: undefined,
        flagged: q && priceFor(q, events, e.date).flagged.includes(String(e._id)),
      };
    })
    .sort((a, b) => b.updatedAt - a.updatedAt);
  const visits = await Visit.find(admin ? {} : { farmer: req.user._id })
    .select('-farmer')
    .sort({ updatedAt: -1 })
    .lean();
  res.json({
    ...c,
    today: localDay(),
    crops,
    visits,
    reports,
    listings: listings.map((l) => ({
      id: l.listing_id,
      crop: l.crop.name,
      kg: l.available_kg,
      grade: l.grade,
    })),
    home: req.user.village,
  });
};
exports.configure = async (req, res) => {
  const c = await settings(),
    { group, id, remove, revision, values: v } = req.body;
  ok(v && typeof v === 'object');
  if (group === 'rules') {
    c.factor = num(v.factor, 1, 5);
    c.minutes = num(v.minutes, 1, 480);
  } else {
    ok(['villages', 'markets', 'vehicles', 'quotes'].includes(group));
    const list = c[group],
      index = list.findIndex((x) => x.id === id);
    ok(!id || index >= 0);
    if (remove) {
      ok(index >= 0);
      if (group === 'markets')
        ok(
          !c.quotes.some((q) => q.market === id) &&
            !(await Report.exists({ market: id })) &&
            !(await Visit.exists({ market: id })) &&
            !(await Receipt.exists({ market: id })),
          'Remove linked quotes first. Markets with recorded activity must be retained.',
        );
      ok(list.length > 1, 'Keep at least one entry.');
      list.splice(index, 1);
    } else {
      let x = { id: id || randomUUID() };
      if (group === 'quotes') {
        await cropCheck(v);
        ok(c.markets.some((m) => m.id === v.market));
        Object.assign(x, {
          crop: v.crop,
          grade: v.grade,
          market: v.market,
          price: num(v.price, 0.01),
          supply: num(v.supply),
          demand: num(v.demand, 1),
          k: num(v.k, 0, 1),
          source: label(v.source),
          updated: Date.now(),
        });
        ok(
          !list.some(
            (q) => q.id !== id && q.market === x.market && q.crop === x.crop && q.grade === x.grade,
          ),
          'Edit the existing quote for this market, crop and grade.',
        );
      } else {
        x.name = label(v.name);
        if (group === 'vehicles')
          Object.assign(x, {
            base: num(v.base),
            rate: num(v.rate),
            capacity: num(v.capacity, 1),
            speed: num(v.speed, 1, 150),
          });
        else {
          x.lat = num(v.lat, -90, 90);
          x.lon = num(v.lon, -180, 180);
          if (group === 'villages') x.district = label(v.district);
          else {
            ok(
              Array.isArray(v.days) &&
                v.days.length &&
                v.days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6) &&
                clock(v.open) &&
                clock(v.close) &&
                minutes(v.open) < minutes(v.close),
              'Select weekdays and valid opening hours.',
            );
            Object.assign(x, {
              days: [...new Set(v.days)],
              open: v.open,
              close: v.close,
              fee: num(v.fee),
              commission: num(v.commission, 0, 100),
            });
          }
        }
        ok(
          !list.some(
            (r) =>
              r.id !== id && r.name.toLowerCase() === x.name.toLowerCase() && r.district === x.district,
          ),
          'Name already in use.',
        );
      }
      if (index >= 0) list[index] = x;
      else list.push(x);
    }
  }
  const result = await Config.updateOne(
    { _id: 'main', revision: num(revision) },
    {
      $set: group === 'rules' ? { factor: c.factor, minutes: c.minutes } : { [group]: c[group] },
      $inc: { revision: 1 },
    },
  );
  ok(result.modifiedCount, 'Settings changed. Refresh and try again.');
  res.json({ ok: true });
};
async function compute(req) {
  const c = await settings(),
    p = req.body;
  validDate(p.date);
  ok(clock(p.time) && c.villages.some((v) => v.id === p.village), 'Choose a village and time.');
  await cropCheck(p);
  num(p.kg, 0.01);
  num(p.extra, 0, 1000000);
  num(p.margin);
  if (p.extra) ok(c.markets.some((m) => m.id === p.target));
  return rank(c, p, await observations(), await Visit.find({ date: p.date }).lean(), req.user._id);
}
exports.plan = async (req, res) => res.json(await compute(req));
exports.visit = async (req, res) => {
  const p = req.body;
  ok(
    Object.hasOwn(weights, p.status) && p.status !== 'Cancelled' && !p.extra,
    'Reset the simulation before saving.',
  );
  const result = await compute(req);
  ok(
    p.date >= localDay() && result.rows.some((r) => r.id === p.market && r.net > 0),
    'Select an available market today or later.',
  );
  const { date, crop, grade, market, status, kg } = p;
  await Visit.findOneAndUpdate(
    { farmer: req.user._id, date, crop, grade },
    { $set: { market, status, kg } },
    { upsert: true },
  );
  res.json({ ok: true });
};
exports.cancel = async (req, res) => {
  ok(/^[a-f0-9]{24}$/.test(req.params.id));
  ok(
    (
      await Visit.updateOne(
        { _id: req.params.id, farmer: req.user._id },
        { $set: { status: 'Cancelled' } },
      )
    ).matchedCount,
  );
  res.json({ ok: true });
};
exports.report = async (req, res) => {
  const { market, date, crop, grade, kg, price, photo } = req.body;
  validDate(date);
  await cropCheck(req.body);
  num(kg, 0.01);
  num(price, 0.01);
  const c = await settings();
  ok(
    date <= localDay() && c.markets.some((m) => m.id === market && m.days.includes(weekday(date))),
    'Choose a past or current Haat day.',
  );
  ok(
    c.quotes.some((q) => q.market === market && q.crop === crop && q.grade === grade),
    'No admin quote for this crop, grade and market.',
  );
  if (photo)
    ok(
      typeof photo === 'string' &&
        photo.length < 1400000 &&
        /^data:image\/(jpeg|png);base64,(iVBORw0KGgo|\/9j\/)[a-zA-Z0-9+/]+=*$/.test(photo),
      'Use a PNG or JPEG under 1 MB.',
    );
  const exists = await Report.exists({ farmer: req.user._id, date, crop, grade, market });
  ok(!exists, 'You already reported this session.');
  await Report.create({
    market,
    date,
    crop,
    grade,
    kg,
    price,
    farmer: req.user._id,
    photo: photo || '',
    evidence: !!photo,
    status: 'Submitted',
  });
  res.status(201).json({ ok: true });
};
exports.review = async (req, res) => {
  const { status } = req.body;
  ok(['Approved', 'Rejected', 'Submitted'].includes(status) && /^[a-f0-9]{24}$/.test(req.params.id));
  ok((await Report.updateOne({ _id: req.params.id }, { $set: { status } })).matchedCount);
  res.json({ ok: true });
};
exports.photo = async (req, res) => {
  ok(/^[a-f0-9]{24}$/.test(req.params.id));
  const row = await Report.findById(req.params.id);
  ok(row?.photo);
  res.json({ photo: row.photo });
};
