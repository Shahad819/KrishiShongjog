
const express = require('express');
const router = express.Router();

const priceLockController = require('../controllers/priceLockController');
const { protect, allowRoles } = require('../middlewares/authMiddleware');

// Only authenticated buyers can lock the pool price.
router.post(
  '/:poolId/lock',
  protect,
  allowRoles('BUYER'),
  priceLockController.lockPrice
);

module.exports = router;
