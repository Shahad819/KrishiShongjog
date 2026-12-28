const express = require('express');
const router = express.Router();
const marketController = require('../controllers/marketController');
const { protect, allowRoles } = require('../middlewares/authMiddleware');

router.get('/listings', marketController.getListings);
// Creating a crop listing requires a logged-in farmer; identity comes from JWT.
router.post('/listings', protect, allowRoles('FARMER'), marketController.createListing);
router.get('/benchmarks', marketController.getBenchmarks);
router.post('/benchmarks', marketController.publishBenchmark);
router.get('/meta', marketController.getMarketMeta);

module.exports = router;