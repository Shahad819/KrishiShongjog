const mongoose = require('mongoose');
require('dotenv').config();

const connectDB = require('./config/db');
const Counter = require('./models/Counter');
const Crop = require('./models/Crop');
const Hub = require('./models/Hub');

async function seedCatalog() {
  await connectDB();

  // Add crops only if they do not already exist.
  const crops = [
    {
      name: 'Miniket Rice',
      bangla_name: 'মিনিকেট চাল',
      category: 'Grain',
      unit: 'kg',
    },
    {
      name: 'Diamond Potato',
      bangla_name: 'ডায়মন্ড আলু',
      category: 'Vegetable',
      unit: 'kg',
    },
    {
      name: 'Deshi Onion',
      bangla_name: 'দেশি পেঁয়াজ',
      category: 'Spice',
      unit: 'kg',
    },
    {
      name: 'Red Tomato',
      bangla_name: 'লাল টমেটো',
      category: 'Vegetable',
      unit: 'kg',
    },
  ];

  for (const cropData of crops) {
    const existing = await Crop.findOne({ name: cropData.name });

    if (!existing) {
      const crop_id = await Counter.getNextId('cropId', 'CROP');
      await Crop.create({ crop_id, ...cropData });
      console.log(`Added crop: ${cropData.name}`);
    } else {
      console.log(`Already exists: ${cropData.name}`);
    }
  }

  // Add hubs only if they do not already exist.
  const hubs = [
    {
      name: 'Karwan Bazar Central Hub',
      district: 'Dhaka',
      address: 'Karwan Bazar, Tejgaon, Dhaka',
      latitude: 23.7516,
      longitude: 90.3943,
      total_capacity_kg: 15000,
      available_capacity_kg: 9200,
    },
    {
      name: 'Gabtoli Agro Collection Point',
      district: 'Dhaka',
      address: 'Gabtoli Bus Terminal Road, Dhaka',
      latitude: 23.7837,
      longitude: 90.3442,
      total_capacity_kg: 12000,
      available_capacity_kg: 6800,
    },
    {
      name: 'Bogura North Hub',
      district: 'Bogura',
      address: 'Sherpur Road, Bogura',
      latitude: 24.8465,
      longitude: 89.3773,
      total_capacity_kg: 10000,
      available_capacity_kg: 7500,
    },
    {
      name: 'Rajshahi Cold Hub',
      district: 'Rajshahi',
      address: 'Shaheb Bazar, Rajshahi',
      latitude: 24.3636,
      longitude: 88.6241,
      total_capacity_kg: 8000,
      available_capacity_kg: 4100,
    },
  ];

  for (const hubData of hubs) {
    const existing = await Hub.findOne({ name: hubData.name });

    if (!existing) {
      const hub_id = await Counter.getNextId('hubId', 'HUB');
      await Hub.create({ hub_id, ...hubData });
      console.log(`Added hub: ${hubData.name}`);
    } else {
      console.log(`Already exists: ${hubData.name}`);
    }
  }

  console.log('Catalog initialization completed.');
}

seedCatalog()
  .catch((err) => {
    console.error('Catalog initialization failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });