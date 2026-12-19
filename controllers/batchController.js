const { DeliveryBatch, grades, decisions } = require('../models/DeliveryBatch');
const { verifyHistory, receiptDigest, entryDigest, headSeal } = require('../services/history');
const demoManager = require('../services/demoManager');

async function load(req, res) {
  const batch = await DeliveryBatch.findById(req.params.id).lean();
  if (!batch) res.status(404).json({ message: 'Delivery not found.' });
  return batch;
}
exports.list = async (_req, res) => {
  const rows = await DeliveryBatch.find().sort({ receivedAt: -1, _id: 1 }).lean();
  res.json(rows.map(b => ({
    id: b._id, crop: b.cropName, hub: b.hubName, farmer: b.farmerName,
    quantityKg: b.quantityKg, status: b.inspections.at(-1)?.decision || 'Awaiting inspection',
  })));
};
exports.detail = async (req, res) => {
  const batch = await load(req, res);
  if (!batch) return;
  const manager = await demoManager(req);
  res.json({ batch, manager: manager?.name || null, publicOrigin: process.env.PUBLIC_APP_URL || '' });
};
exports.verify = async (req, res) => {
  const batch = await load(req, res);
  if (batch) res.json({ ...verifyHistory(batch), batch });
};

async function append(req, res, correction) {
  const manager = await demoManager(req);
  if (!manager) return res.status(403).json({ message: 'Inspect from localhost with the local demo manager enabled and seeded.' });
  const { grade, decision, note = '', revision } = req.body || {};
  if (!grades.includes(grade) || !decisions.includes(decision)) {
    return res.status(400).json({ message: 'Choose a valid observed grade and decision.' });
  }
  if (typeof note !== 'string' || note.length > 500 || (correction && !note.trim())) {
    return res.status(400).json({ message: 'Use up to 500 characters. Corrections require a reason.' });
  }
  const batch = await load(req, res);
  if (!batch) return;
  if (!verifyHistory(batch).valid) return res.status(409).json({ message: 'History verification failed. This delivery cannot accept changes.' });
  const count = batch.inspections.length;
  const previous = batch.inspections.at(-1);
  if (correction ? !previous || revision !== count : count !== 0) {
    return res.status(409).json({ message: 'This batch has changed. Reload the batch to see the saved history.' });
  }
  if (correction && grade === previous.grade && decision === previous.decision && note.trim() === previous.note) {
    return res.status(400).json({ message: 'Change the grade, decision or note before saving a correction.' });
  }
  const entry = { kind: correction ? 'Correction' : 'Inspection', grade, decision, note: note.trim(),
    manager: manager._id, managerId: manager.user_id, managerName: manager.name, inspectedAt: new Date() };
  entry.digest = entryDigest(previous?.digest || receiptDigest(batch), count + 1, entry);
  // The receipt seal acts as the version. Only one writer can advance that version.
  const updated = await DeliveryBatch.findOneAndUpdate(
    { _id: batch._id, seal: batch.seal },
    { $push: { inspections: entry }, $set: { seal: headSeal(batch._id, count + 1, entry.digest) } },
    { returnDocument: 'after', runValidators: true },
  ).lean();
  if (!updated) return res.status(409).json({ message: 'Another tab saved first. Reload the batch.' });
  res.status(201).json(updated);
}
exports.inspect = (req, res) => append(req, res, false);
exports.correct = (req, res) => append(req, res, true);
