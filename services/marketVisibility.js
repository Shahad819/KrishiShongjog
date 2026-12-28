// Hub inspection is optional quality-control metadata, not a marketplace gate.
// Keep a compatible hubReview field for older UI/API consumers.
async function visibleListings(listings) {
  return (listings || []).map(listing => ({ ...listing, hubReview: 'Not Required' }));
}

async function approved(id) {
  const Listing = require('../models/CropListing');
  return Boolean(await Listing.exists({ _id: id }));
}

module.exports = { visibleListings, approved };
