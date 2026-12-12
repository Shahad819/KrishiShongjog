
const Notification = require('../models/Notification');

// Save a notification and send it immediately to the recipient's
// Socket.IO notification room if the recipient is connected.
async function sendNotification(io, details) {
  const {
    recipientId,
    recipientRole,
    title,
    message,
    type = 'GENERAL',
    poolId = null,
    reservationId = null,
  } = details;

  const notification = await Notification.create({
    recipient: recipientId,
    recipient_role: recipientRole,
    title,
    message,
    type,
    related_pool: poolId,
    related_reservation: reservationId,
  });

  if (io) {
    io.to(`user:${recipientId}`).emit('notification', notification);
  }

  return notification;
}

module.exports = { sendNotification };
