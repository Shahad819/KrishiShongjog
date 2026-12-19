const mongoose = require('mongoose');

const counterSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  seq: { type: Number, default: 0 },
});

counterSchema.statics.getNextId = async function (sequenceName, prefix, padLength = 5) {
  const counter = await this.findByIdAndUpdate(
    sequenceName,
    { $inc: { seq: 1 } },
    { returnDocument: 'after', upsert: true }
  );
  return `${prefix}${String(counter.seq).padStart(padLength, '0')}`;
};

module.exports = mongoose.model('Counter', counterSchema);