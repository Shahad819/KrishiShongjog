const { Schema } = require('mongoose');
module.exports = {
  otpHash: { type: String, select: false },
  expires: Date,
  attempts: Number,
  deliveredAt: Date,
  complaint: {
    type: new Schema(
      {
        description: String,
        photo: String,
        recordedAt: Date,
        latitude: Number,
        longitude: Number,
        resolvedAt: Date,
        resolution: String,
        reviewer: String,
      },
      { _id: false },
    ),
  },
};
