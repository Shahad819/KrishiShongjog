const mongoose = require('mongoose');
require('dotenv').config();

const connectDB = require('./config/db');
const { DeliveryBatch } = require('./models/DeliveryBatch');
const { receiveDelivery } = require('./services/deliveries');
const { historyKey } = require('./services/history');
const User = require('./models/User');
const Hub = require('./models/Hub');
const Crop = require('./models/Crop');
const CropListing = require('./models/CropListing');

// Reuse original demo records when they are present. Insert missing rows only.
async function addRows(Model, idField, rows, lookup) {
  const result = [];
  for (const row of rows) {
    const query = { $or: [{ [idField]: row[idField] }, lookup(row)] };
    let existing = await Model.findOne(query);
    if (!existing) {
      try {
        existing = await Model.create(row);
      } catch (err) {
        if (err.code !== 11000) throw err;
        existing = await Model.findOne(query);
        if (!existing) throw err;
      }
    }
    result.push(existing);
  }
  return result;
}

async function seedDatabase() {
  historyKey();
  await connectDB();

  // Seed Users
  const users = await addRows(User, 'user_id', [
    { user_id: 'DEMO-USER00001', name: 'Abdul Karim', role: 'FARMER', phone: '01711000001', district: 'Bogura' },
    { user_id: 'DEMO-USER00002', name: 'Rahima Begum', role: 'FARMER', phone: '01711000002', district: 'Rajshahi' },
    { user_id: 'DEMO-USER00003', name: 'Kamal Hossain', role: 'FARMER', phone: '01711000003', district: 'Rangpur' },
    { user_id: 'DEMO-USER00004', name: 'Dhaka Fresh Mart', role: 'BUYER', phone: '01811000001', district: 'Dhaka' },
    { user_id: 'DEMO-USER00005', name: 'Shwapno Agro Supply', role: 'BUYER', phone: '01811000002', district: 'Dhaka' },
    { user_id: 'DEMO-USER00006', name: 'Admin Observer', role: 'ADMIN', phone: '01911000001', district: 'Dhaka' },
  ], r => ({ phone: r.phone }));

  // Seed Hubs
  const hubs = await addRows(Hub, 'hub_id', [
    { hub_id: 'DEMO-HUB00001', name: 'Karwan Bazar Central Hub', district: 'Dhaka', address: 'Karwan Bazar, Tejgaon, Dhaka', latitude: 23.7516, longitude: 90.3943, total_capacity_kg: 15000, available_capacity_kg: 9200 },
    { hub_id: 'DEMO-HUB00002', name: 'Gabtoli Agro Collection Point', district: 'Dhaka', address: 'Gabtoli Bus Terminal Road, Dhaka', latitude: 23.7837, longitude: 90.3442, total_capacity_kg: 12000, available_capacity_kg: 6800 },
    { hub_id: 'DEMO-HUB00003', name: 'Bogura North Hub', district: 'Bogura', address: 'Sherpur Road, Bogura', latitude: 24.8465, longitude: 89.3773, total_capacity_kg: 10000, available_capacity_kg: 7500 },
    { hub_id: 'DEMO-HUB00004', name: 'Rajshahi Cold Hub', district: 'Rajshahi', address: 'Shaheb Bazar, Rajshahi', latitude: 24.3636, longitude: 88.6241, total_capacity_kg: 8000, available_capacity_kg: 4100 },
  ], r => ({ name: r.name, district: r.district }));

  // Seed Crops
  const crops = await addRows(Crop, 'crop_id', [
    { crop_id: 'DEMO-CROP00001', name: 'Miniket Rice', bangla_name: 'মিনিকেট চাল', category: 'Grain', unit: 'kg' },
    { crop_id: 'DEMO-CROP00002', name: 'Diamond Potato', bangla_name: 'ডায়মন্ড আলু', category: 'Vegetable', unit: 'kg' },
    { crop_id: 'DEMO-CROP00003', name: 'Deshi Onion', bangla_name: 'দেশি পেঁয়াজ', category: 'Spice', unit: 'kg' },
    { crop_id: 'DEMO-CROP00004', name: 'Red Tomato', bangla_name: 'লাল টমেটো', category: 'Vegetable', unit: 'kg' },
  ], r => ({ name: r.name }));

  // Seed Crop Listings
  const listings = await addRows(CropListing, 'listing_id', [
    { listing_id: 'DEMO-LIST00001', farmer: users[0]._id, crop: crops[0]._id, hub: hubs[0]._id, grade: 'A', quantity_kg: 1200, available_kg: 1200, asking_price_bdt: 69.5, harvest_date: new Date(Date.now() - 2 * 86400000) },
    { listing_id: 'DEMO-LIST00002', farmer: users[0]._id, crop: crops[1]._id, hub: hubs[2]._id, grade: 'A', quantity_kg: 2500, available_kg: 2100, asking_price_bdt: 36.0, harvest_date: new Date(Date.now() - 1 * 86400000) },
    { listing_id: 'DEMO-LIST00003', farmer: users[1]._id, crop: crops[2]._id, hub: hubs[3]._id, grade: 'A', quantity_kg: 800, available_kg: 800, asking_price_bdt: 88.0, harvest_date: new Date(Date.now() - 3 * 86400000) },
    { listing_id: 'DEMO-LIST00004', farmer: users[2]._id, crop: crops[3]._id, hub: hubs[1]._id, grade: 'A', quantity_kg: 600, available_kg: 450, asking_price_bdt: 52.0, harvest_date: new Date() },
    { listing_id: 'DEMO-LIST00005', farmer: users[1]._id, crop: crops[0]._id, hub: hubs[0]._id, grade: 'B', quantity_kg: 1500, available_kg: 1500, asking_price_bdt: 64.0, harvest_date: new Date(Date.now() - 4 * 86400000) },
  ], r => ({ listing_id: r.listing_id.slice(5), crop: r.crop, farmer: r.farmer, hub: r.hub }));

  await addRows(User, 'user_id', [{
    user_id: 'DEMO-MINA', name: 'Mina', role: 'HUB_MANAGER', phone: 'demo-mina-local', district: 'Dhaka',
  }], r => ({ user_id: r.user_id }));
  for (const [id, quantityKg] of [['T-101', 60], ['T-102', 35]]) {
    if (!await DeliveryBatch.exists({ _id: id })) await receiveDelivery(id, listings[3].listing_id, quantityKg);
  }
  console.log('Marketplace fixtures and two deliveries are ready. Existing rows were preserved.');
}

seedDatabase().catch(err => {
  console.error('Seed failed:', err.message);
  process.exitCode = 1;
}).finally(() => mongoose.disconnect());
