const { DeliveryBatch } = require('../models/DeliveryBatch');
const { verifyHistory } = require('./history');

// A rejection is terminal for the public listing, even after an inspection correction.
async function visibleListings(listings) {
  if (!listings.length) return [];
  const separate = await DeliveryBatch.find({ listing: { $in: listings.map(row => row._id) } }).lean();
  const deliveries = new Map();
  for (const batch of separate) {
    const key = String(batch.listing);
    if (!deliveries.has(key)) deliveries.set(key, []);
    deliveries.get(key).push(batch);
  }

  const visible = [];
  for (const { initialBatch, ...listing } of listings) {
    const batches = deliveries.get(String(listing._id)) || [];
    if (initialBatch) batches.push(initialBatch);
    if (batches.some(batch => !verifyHistory(batch).valid ||
        batch.inspections.some(entry => entry.decision === 'Rejected'))) continue;

    const approved = batches.length > 0 && batches.every(batch => batch.inspections.at(-1)?.decision === 'Approved');
    visible.push({ ...listing, hubReview: approved ? 'Approved' : 'Pending' });
  }
  return visible;
}

async function approved(id){
  const row=await require('../models/CropListing').findById(id).select('+initialBatch').lean();
  return row && (await visibleListings([row]))[0]?.hubReview==='Approved';
}
module.exports = {visibleListings,approved};
