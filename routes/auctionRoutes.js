const express = require('express');
const router = express.Router();
const auctionController = require('../controllers/auctionController');

router.get('/overview', auctionController.getAuctionOverview);
router.post('/configs', auctionController.upsertCollarConfig);
router.post('/listings', auctionController.submitRoutedFarmerListing);
router.post('/orders', auctionController.submitBuyerOrder);
router.post('/clear', auctionController.runClearingBatch);
router.get('/escrow-stubs', auctionController.getEscrowStubs);

module.exports = router;