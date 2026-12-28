const express = require('express');
const router = express.Router();
const auctionController = require('../controllers/auctionController');

const {protect,allowRoles}=require('../middlewares/authMiddleware');
router.use(protect);
const hub=allowRoles('ADMIN','HUB_MANAGER');
router.get('/overview', auctionController.getAuctionOverview);
router.post('/configs',hub, auctionController.upsertCollarConfig);
router.post('/listings',allowRoles('ADMIN','FARMER'), auctionController.submitRoutedFarmerListing);
router.post('/orders',allowRoles('ADMIN','BUYER'), auctionController.submitBuyerOrder);
router.post('/clear',hub, auctionController.runClearingBatch);
router.get('/escrow-stubs', auctionController.getEscrowStubs);

module.exports = router;