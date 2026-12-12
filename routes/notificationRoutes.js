
const express = require('express');
const router = express.Router();

const notificationController = require('../controllers/notificationController');
const { protect, allowRoles } = require('../middlewares/authMiddleware');

// Only an authenticated farmer can view their own notifications.
router.get(
  '/farmer/me',
  protect,
  allowRoles('FARMER'),
  notificationController.getFarmerNotifications
);

// A farmer can mark only their own notification as read.
router.patch(
  '/:notificationId/read',
  protect,
  allowRoles('FARMER'),
  notificationController.markNotificationAsRead
);

module.exports = router;
