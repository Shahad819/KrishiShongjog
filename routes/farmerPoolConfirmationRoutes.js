
const express = require('express');
const router = express.Router();

const farmerPoolConfirmationController = require('../controllers/farmerPoolConfirmationController');
const { protect, allowRoles } = require('../middlewares/authMiddleware');

// Only authenticated farmers can confirm harvest availability.
router.post(
  '/:poolId/confirm-farmer',
  protect,
  allowRoles('FARMER'),
  farmerPoolConfirmationController.confirmFarmerAvailability
);

module.exports = router;
