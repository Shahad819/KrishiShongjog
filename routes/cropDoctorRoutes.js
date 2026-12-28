const express = require('express');
const router = express.Router();
const { protect, allowRoles } = require('../middlewares/authMiddleware');
const Scan = require('../models/CropScan');
const doctor = require('../services/cropDoctor');
const { check } = require('../services/settlement');
const active = new Set();
router.use(protect, allowRoles('FARMER', 'HUB_MANAGER', 'ADMIN'), (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
router.get('/', async (req, res) => {
  const scans = await Scan.find({ owner: req.user._id })
    .select('-owner -__v')
    .sort({ createdAt: -1 })
    .limit(20)
    .lean();
  res.json({ ...doctor.capabilities(), scans });
});
router.post('/detect', express.json({ limit: '7mb' }), async (req, res) => {
  const { provider, crop, photo, consent } = req.body || {};
  check(['local', 'external'].includes(provider), 'Choose a scan method.');
  check(typeof crop === 'string' && crop.trim() && crop.length <= 60, 'Choose a crop.');
  if (provider === 'external')
    check(consent === true, 'Confirm that you agree to send this photo to Pl@ntNet.');
  const owner = String(req.user._id);
  check(!active.has(owner) && active.size < 4, 'Scanner busy. Please wait and retry.', 429);
  active.add(owner);
  try {
    const bytes = await doctor.photoBuffer(photo);
    const result = provider === 'external' ? await doctor.external(bytes) : await doctor.local(bytes, crop);
    const scan = await Scan.create({ ...result, owner, crop: crop.trim() });
    res.status(201).json({ scan, remaining: result.remaining });
  } finally {
    active.delete(owner);
  }
});
module.exports = router;
