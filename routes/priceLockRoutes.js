
const express = require('express');
const router = express.Router();

const priceLockController = require('../controllers/priceLockController');
const { protect, allowRoles } = require('../middlewares/authMiddleware');

// Only an authenticated ADMIN can perform the final pool price lock.
router.post(
  '/:poolId/lock',
  protect,
  allowRoles('ADMIN'),
  priceLockController.lockPrice
);

module.exports = router;
