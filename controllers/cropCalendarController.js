const { bangladeshCropCalendar } = require('../data/bangladeshCropCalendar');
exports.getCropCalendar = (_req, res) => res.json({ country: 'Bangladesh', sourceType: 'static-agricultural-reference', crops: bangladeshCropCalendar });
