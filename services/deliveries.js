// Standalone intake also needs the models used by Mongoose populate.
require('../models/User');
require('../models/Crop');
require('../models/Hub');
const CropListing = require('../models/CropListing');
const { DeliveryBatch } = require('../models/DeliveryBatch');
const { receiptDigest, headSeal } = require('./history');

function makeReceipt(id, listing, quantityKg) {
  const batch = {
    _id: id, listing: listing._id, listingId: listing.listing_id, farmer: listing.farmer._id, farmerName: listing.farmer.name,
    hub: listing.hub._id, hubName: listing.hub.name, crop: listing.crop._id, cropName: listing.crop.name,
    advertisedGrade: listing.grade, quantityKg, receivedAt: new Date(), inspections: [],
  };
  batch.seal = headSeal(id, 0, receiptDigest(batch));
  return batch;
}

async function receiveDelivery(id, listingId, quantityKg) {
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(id) || !Number.isFinite(quantityKg) || quantityKg <= 0) {
    throw new Error('Use a unique delivery ID (1–64 letters, digits, underscores or hyphens) and a positive quantity in kg.');
  }
  const listing = await CropListing.findOne({ listing_id: listingId }).populate('farmer crop hub').lean();
  if (!listing?.farmer || !listing.crop || !listing.hub) throw new Error('Listing or linked farmer, crop or hub is missing.');
  const batch = makeReceipt(id, listing, quantityKg);
  const saved = await DeliveryBatch.findOneAndUpdate({ _id: id }, { $setOnInsert: batch },
    { upsert: true, returnDocument: 'after', runValidators: true }).lean();
  if (String(saved.listing) !== String(listing._id) || saved.quantityKg !== quantityKg) {
    throw new Error('That delivery ID is already assigned to another receipt.');
  }
  return saved;
}
module.exports = { receiveDelivery, makeReceipt };
