const express = require('express');
const router = express.Router();
const marketController = require('../controllers/marketController');

router.get('/listings', marketController.getListings);
router.post('/listings', marketController.createListing);
router.get('/benchmarks', marketController.getBenchmarks);
router.post('/benchmarks', marketController.upsertBenchmark);
router.get('/meta', marketController.getMarketMeta);

module.exports = router;