
const express = require('express');
const router = express.Router();

const buyerReservationController = require('../controllers/buyerReservationController');
const { protect, allowRoles } = require('../middlewares/authMiddleware');

// Only authenticated buyers can reserve harvest.
router.post(
  '/',
  protect,
  allowRoles('BUYER'),
  buyerReservationController.createReservation
);

// The listing owner (farmer) confirms direct reservations; pool reservations use the price-lock workflow.
router.post(
  '/:reservationId/confirm',
  protect,
  allowRoles('FARMER'),
  buyerReservationController.confirmDirectReservation
);

// Buyers can view their own reservations.
// Admins can access the reservation review endpoint.
router.get(
  '/buyer/:buyerId',
  protect,
  allowRoles('BUYER', 'ADMIN'),
  buyerReservationController.getBuyerReservations
);

module.exports = router;
