const express = require('express');
const router = express.Router();
const controller = require('../controllers/cropCalendarController');
// Static Bangladesh crop calendar only. No external weather provider is used.
router.get('/', controller.getCropCalendar);
module.exports = router;
