
const express = require('express');
const router = express.Router();

const buyerDemandPoolController = require('../controllers/buyerDemandPoolController');
const { protect, allowRoles } = require('../middlewares/authMiddleware');

// Only farmers can create demand pools.
router.post(
  '/',
  protect,
  allowRoles('FARMER'),
  buyerDemandPoolController.createDemandPool
);

// Authenticated users can view pools.
// The controller will filter results according to their role.
router.get(
  '/',
  protect,
  buyerDemandPoolController.getDemandPools
);

router.get('/available-listings', protect, allowRoles('FARMER'), buyerDemandPoolController.availableListings);

// Authenticated users can view pool details.
router.get(
  '/:poolId',
  protect,
  buyerDemandPoolController.getDemandPoolDetails
);

// Authenticated users can check pool readiness.
router.get(
  '/:poolId/readiness',
  protect,
  buyerDemandPoolController.checkPoolReadiness
);

module.exports = router;
