const { createHmac } = require('node:crypto');

function historyKey() {
  if (!/^[0-9a-f]{64}$/i.test(process.env.HISTORY_KEY || '')) {
    throw new Error('HISTORY_KEY must be 64 hexadecimal characters. Run npm run setup for a fresh installation, or restore your original .env.');
  }
  return Buffer.from(process.env.HISTORY_KEY, 'hex');
}
function sign(parts) {
  return createHmac('sha256', historyKey()).update(JSON.stringify(parts)).digest('hex');
}
function receiptDigest(b) {
  return sign(['receipt-v1', b._id, String(b.listing), b.listingId, String(b.hub), b.hubName,
    String(b.farmer), b.farmerName, String(b.crop), b.cropName, b.advertisedGrade,
    b.quantityKg, b.receivedAt.toISOString()]);
}
function entryDigest(previous, index, e) {
  return sign(['entry-v1', previous, index, e.kind, e.grade, e.decision, e.note,
    String(e.manager), e.managerId, e.managerName, e.inspectedAt.toISOString()]);
}
function headSeal(id, count, digest) {
  return sign(['head-v1', id, count, digest]);
}
function verifyHistory(batch) {
  try {
    let digest = receiptDigest(batch);
    for (const [index, entry] of batch.inspections.entries()) {
      digest = entryDigest(digest, index + 1, entry);
      if (digest !== entry.digest) return { valid: false, message: 'History mismatch at entry ' + (index + 1) + '. Check the original delivery record.' };
    }
    if (batch.seal === headSeal(batch._id, batch.inspections.length, digest)) {
      return { valid: true, message: 'History verified. The delivery and all ' + batch.inspections.length + ' inspection entries match their saved seals.' };
    }
  } catch {
    // A malformed stored field is also a failed check.
  }
  return { valid: false, message: 'History mismatch. The delivery details or the end of the history have changed.' };
}
module.exports = { historyKey, receiptDigest, entryDigest, headSeal, verifyHistory };
