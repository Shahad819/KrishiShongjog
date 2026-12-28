const express = require('express');
const router = express.Router();
const { protect } = require('../middlewares/authMiddleware');
const controller = require('../controllers/ratingController');
router.use(protect);
router.get('/', controller.getRatings);
router.get('/reports', controller.getReports);
router.post('/reports', controller.createAdminReport);
module.exports = router;
