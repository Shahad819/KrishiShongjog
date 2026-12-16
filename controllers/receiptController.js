const crypto = require('node:crypto');
const Receipt = require('../models/PriceReceipt');
const { check, totals, agreements, monitor } = require('../services/settlement');
const digest = (id, code) =>
  crypto
    .createHmac('sha256', process.env.JWT_SECRET)
    .update(id + ':' + code)
    .digest('hex');
const detail = (value) => {
  check(
    typeof value === 'string' && value.trim().length >= 3 && value.length <= 800,
    'Provide a description of 3–800 characters.',
  );
  return value.trim();
};
exports.list = async (req, res) => {
  const role = req.user.role;
  const filter =
    role === 'BUYER' ? { buyer: req.user._id } : role === 'FARMER' ? { farmer: req.user._id } : {};
  const rows = await Receipt.find(filter)
    .select(role === 'FARMER' ? '-complaint' : '')
    .populate('farmer buyer', 'name')
    .sort({ createdAt: -1 })
    .lean();
  const pending = ['ADMIN', 'HUB_MANAGER'].includes(role)
    ? (await agreements()).filter((a) => !rows.some((r) => r.source === a.source))
    : [];
  const markets=(await require('../services/haat').settings()).markets;
  res.json({ rows, markets, pending, origin: process.env.PUBLIC_APP_URL || '' });
};
exports.issue = async (req, res) => {
  const { source, deductions, charges, note } = req.body;
  const sale = (await agreements()).find((a) => a.source === source);
  check(sale, 'An approved batch and a locked reservation or cleared trade are required.', 409);
  const market=(await require('../services/haat').settings()).markets.find(m=>m.id===req.body.market);
  check(!req.body.market||market,'Choose a valid market.');
  const amounts = totals(sale.kg, sale.rate, deductions, charges);
  try {
    const row = await Receipt.create({
      ...sale,market:market?.id,marketName:market?.name,
      ...amounts,
      note: deductions || charges ? detail(note) : '',
    });
    res.status(201).json(row);
  } catch (e) {
    check(e.code !== 11000, 'Receipt already issued.', 409);
    throw e;
  }
};
exports.decide = async (req, res) => {
  const { decision, reason } = req.body;
  check(['Confirmed', 'Disputed'].includes(decision), 'Invalid decision.');
  const row = await Receipt.findOneAndUpdate(
    { _id: req.params.id, farmer: req.user._id, decision: 'Pending' },
    { $set: { decision, reason: decision === 'Disputed' ? detail(reason) : '', decidedAt: new Date() } },
  );
  check(row, 'Receipt unavailable or already reviewed.', 409);
  res.json({ ok: true });
};
exports.code = async (req, res) => {
  const code = String(crypto.randomInt(100000, 1000000));
  const expires = new Date(Date.now() + 300000);
  const row = await Receipt.findOneAndUpdate(
    { _id: req.params.id, deliveredAt: null, complaint: null },
    { $set: { otpHash: digest(req.params.id, code), expires, attempts: 0 } },
  );
  check(row, 'Delivery is closed or unavailable.', 409);
  res.json({ code, expires });
};
exports.deliver = async (req, res) => {
  const id = req.params.id;
  const filter = {
    _id: id,
    buyer: req.user._id,
    deliveredAt: null,
    complaint: null,
    expires: { $gt: new Date() },
    attempts: { $lt: 5 },
  };
  const hash = digest(id, req.body.code);
  const row = await Receipt.findOneAndUpdate(
    { ...filter, otpHash: hash },
    { $set: { deliveredAt: new Date() }, $unset: { otpHash: 1, expires: 1 } },
  );
  if (!row) await Receipt.updateOne({ ...filter, otpHash: { $ne: hash } }, { $inc: { attempts: 1 } });
  check(row, 'Code invalid, expired or used. Ask the hub for a new code.', 409);
  res.json({ ok: true });
};
exports.dispute = async (req, res) => {
  const { description, photo, latitude, longitude } = req.body;
  const complaint = { description: detail(description), recordedAt: new Date() };
  if (photo) {
    check(
      typeof photo === 'string' &&
        photo.length < 2800000 &&
        /^data:image\/(png|jpeg);base64,[a-zA-Z0-9+/]+=*$/.test(photo),
      'Use a JPEG or PNG under 2 MB.',
    );
    const bytes = Buffer.from(photo.split(',')[1], 'base64');
    check(
      bytes.length <= 2000000 && bytes.toString('hex', 0, 4).match(/^(89504e47|ffd8ff)/),
      'Invalid image.',
    );
    complaint.photo = photo;
  }
  if (latitude != null || longitude != null) {
    check(
      Number.isFinite(latitude) &&
        Math.abs(latitude) <= 90 &&
        Number.isFinite(longitude) &&
        Math.abs(longitude) <= 180,
      'Invalid coordinates.',
    );
    Object.assign(complaint, { latitude, longitude });
  }
  const row = await Receipt.findOneAndUpdate(
    { _id: req.params.id, buyer: req.user._id, complaint: null },
    { $set: { complaint }, $unset: { otpHash: 1, expires: 1 } },
  );
  check(row, 'Delivery unavailable or already disputed.', 409);
  res.json({ ok: true });
};
exports.freshness = async (req, res) => res.json(await monitor());
