
const mongoose = require('mongoose');
const Notification = require('../models/Notification');

// Get notifications belonging to the authenticated farmer.
exports.getFarmerNotifications = async (req, res, next) => {
  try {
    const farmerId = req.user?._id;

    if (!farmerId || req.user.role !== 'FARMER') {
      return res.status(403).json({
        message: 'Only farmers can access farmer notifications.',
      });
    }

    const notifications = await Notification.find({
      recipient: farmerId,
      recipient_role: 'FARMER',
    }).sort({ createdAt: -1 });

    const unreadCount = notifications.filter(
      notification => !notification.isRead
    ).length;

    return res.status(200).json({
      count: notifications.length,
      unreadCount,
      notifications,
    });
  } catch (error) {
    next(error);
  }
};

// Mark only the authenticated farmer's own notification as read.
exports.markNotificationAsRead = async (req, res, next) => {
  try {
    const farmerId = req.user?._id;
    const { notificationId } = req.params;

    if (!farmerId || req.user.role !== 'FARMER') {
      return res.status(403).json({
        message: 'Only farmers can update farmer notifications.',
      });
    }

    if (!mongoose.isValidObjectId(notificationId)) {
      return res.status(400).json({
        message: 'Invalid notification ID.',
      });
    }

    const notification = await Notification.findOneAndUpdate(
      {
        _id: notificationId,
        recipient: farmerId,
        recipient_role: 'FARMER',
      },
      {
        $set: { isRead: true },
      },
      {
        new: true,
      }
    );

    if (!notification) {
      return res.status(404).json({
        message: 'Notification not found in your account.',
      });
    }

    return res.status(200).json({
      message: 'Notification marked as read.',
      notification,
    });
  } catch (error) {
    next(error);
  }
};
