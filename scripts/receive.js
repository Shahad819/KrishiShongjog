require('dotenv').config();
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const { receiveDelivery } = require('../services/deliveries');
async function main() {
  const [id, listingId, kg] = process.argv.slice(2);
  if (!id || !listingId || !kg) throw new Error('Usage: npm run receive -- DELIVERY-ID LISTING-ID KG');
  await connectDB();
  const batch = await receiveDelivery(id, listingId, Number(kg));
  console.log('Delivery available in Hub inspections:', batch._id);
}
main().catch(err => { console.error(err.message); process.exitCode = 1; }).finally(() => mongoose.disconnect());
