const mongoose = require('mongoose');
require('dotenv').config();

const connectDB = require('./config/db');
const Counter = require('./models/Counter');
const User = require('./models/User');
const Hub = require('./models/Hub');
const Crop = require('./models/Crop');
const MarketBenchmark = require('./models/MarketBenchmark');
const CropListing = require('./models/CropListing');

async function seedDatabase() {
  await connectDB();

  // Reset collections for a clean seed
  await Promise.all([
    Counter.deleteMany({}),
    User.deleteMany({}),
    Hub.deleteMany({}),
    Crop.deleteMany({}),
    MarketBenchmark.deleteMany({}),
    CropListing.deleteMany({}),
  ]);

  // Seed Users
  const users = await User.insertMany([
    { user_id: await Counter.getNextId('userId', 'USER'), name: 'Abdul Karim', role: 'FARMER', phone: '01711000001', district: 'Bogura' },
    { user_id: await Counter.getNextId('userId', 'USER'), name: 'Rahima Begum', role: 'FARMER', phone: '01711000002', district: 'Rajshahi' },
    { user_id: await Counter.getNextId('userId', 'USER'), name: 'Kamal Hossain', role: 'FARMER', phone: '01711000003', district: 'Rangpur' },
    { user_id: await Counter.getNextId('userId', 'USER'), name: 'Dhaka Fresh Mart', role: 'BUYER', phone: '01811000001', district: 'Dhaka' },
    { user_id: await Counter.getNextId('userId', 'USER'), name: 'Shwapno Agro Supply', role: 'BUYER', phone: '01811000002', district: 'Dhaka' },
    { user_id: await Counter.getNextId('userId', 'USER'), name: 'Admin Observer', role: 'ADMIN', phone: '01911000001', district: 'Dhaka' },
  ]);

  // Seed Hubs
  const hubs = await Hub.insertMany([
    { hub_id: await Counter.getNextId('hubId', 'HUB'), name: 'Karwan Bazar Central Hub', district: 'Dhaka', address: 'Karwan Bazar, Tejgaon, Dhaka', latitude: 23.7516, longitude: 90.3943, total_capacity_kg: 15000, available_capacity_kg: 9200 },
    { hub_id: await Counter.getNextId('hubId', 'HUB'), name: 'Gabtoli Agro Collection Point', district: 'Dhaka', address: 'Gabtoli Bus Terminal Road, Dhaka', latitude: 23.7837, longitude: 90.3442, total_capacity_kg: 12000, available_capacity_kg: 6800 },
    { hub_id: await Counter.getNextId('hubId', 'HUB'), name: 'Bogura North Hub', district: 'Bogura', address: 'Sherpur Road, Bogura', latitude: 24.8465, longitude: 89.3773, total_capacity_kg: 10000, available_capacity_kg: 7500 },
    { hub_id: await Counter.getNextId('hubId', 'HUB'), name: 'Rajshahi Cold Hub', district: 'Rajshahi', address: 'Shaheb Bazar, Rajshahi', latitude: 24.3636, longitude: 88.6241, total_capacity_kg: 8000, available_capacity_kg: 4100 },
  ]);

  // Seed Crops
  const crops = await Crop.insertMany([
    { crop_id: await Counter.getNextId('cropId', 'CROP'), name: 'Miniket Rice', bangla_name: 'মিনিকেট চাল', category: 'Grain', unit: 'kg' },
    { crop_id: await Counter.getNextId('cropId', 'CROP'), name: 'Diamond Potato', bangla_name: 'ডায়মন্ড আলু', category: 'Vegetable', unit: 'kg' },
    { crop_id: await Counter.getNextId('cropId', 'CROP'), name: 'Deshi Onion', bangla_name: 'দেশি পেঁয়াজ', category: 'Spice', unit: 'kg' },
    { crop_id: await Counter.getNextId('cropId', 'CROP'), name: 'Red Tomato', bangla_name: 'লাল টমেটো', category: 'Vegetable', unit: 'kg' },
  ]);

  // Seed Verified DAM Benchmarks
  await MarketBenchmark.insertMany([
    { benchmark_id: await Counter.getNextId('benchmarkId', 'BMK'), crop: crops[0]._id, grade: 'A', benchmark_price_bdt: 72.0 },
    { benchmark_id: await Counter.getNextId('benchmarkId', 'BMK'), crop: crops[0]._id, grade: 'B', benchmark_price_bdt: 66.0 },
    { benchmark_id: await Counter.getNextId('benchmarkId', 'BMK'), crop: crops[1]._id, grade: 'A', benchmark_price_bdt: 38.0 },
    { benchmark_id: await Counter.getNextId('benchmarkId', 'BMK'), crop: crops[1]._id, grade: 'B', benchmark_price_bdt: 32.0 },
    { benchmark_id: await Counter.getNextId('benchmarkId', 'BMK'), crop: crops[2]._id, grade: 'A', benchmark_price_bdt: 85.0 },
    { benchmark_id: await Counter.getNextId('benchmarkId', 'BMK'), crop: crops[3]._id, grade: 'A', benchmark_price_bdt: 55.0 },
  ]);

  // Seed Crop Listings
  await CropListing.insertMany([
    { listing_id: await Counter.getNextId('listingId', 'LIST'), farmer: users[0]._id, crop: crops[0]._id, hub: hubs[0]._id, grade: 'A', quantity_kg: 1200, available_kg: 1200, asking_price_bdt: 69.5, harvest_date: new Date(Date.now() - 2 * 86400000) },
    { listing_id: await Counter.getNextId('listingId', 'LIST'), farmer: users[0]._id, crop: crops[1]._id, hub: hubs[2]._id, grade: 'A', quantity_kg: 2500, available_kg: 2100, asking_price_bdt: 36.0, harvest_date: new Date(Date.now() - 1 * 86400000) },
    { listing_id: await Counter.getNextId('listingId', 'LIST'), farmer: users[1]._id, crop: crops[2]._id, hub: hubs[3]._id, grade: 'A', quantity_kg: 800, available_kg: 800, asking_price_bdt: 88.0, harvest_date: new Date(Date.now() - 3 * 86400000) },
    { listing_id: await Counter.getNextId('listingId', 'LIST'), farmer: users[2]._id, crop: crops[3]._id, hub: hubs[1]._id, grade: 'A', quantity_kg: 600, available_kg: 450, asking_price_bdt: 52.0, harvest_date: new Date() },
    { listing_id: await Counter.getNextId('listingId', 'LIST'), farmer: users[1]._id, crop: crops[0]._id, hub: hubs[0]._id, grade: 'B', quantity_kg: 1500, available_kg: 1500, asking_price_bdt: 64.0, harvest_date: new Date(Date.now() - 4 * 86400000) },
  ]);

  console.log('MongoDB seeded successfully with 5 crop listings!');
  await mongoose.disconnect();
}

seedDatabase().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});