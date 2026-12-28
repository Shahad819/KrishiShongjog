const mongoose = require('mongoose');

const defaultUri = 'mongodb://127.0.0.1:27017/krishishongjog';
async function connectDB() {
  const uri = process.env.MONGO_URI || defaultUri;
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 6000 });
  console.log(`MongoDB connected: ${mongoose.connection.name}`);
}

module.exports = connectDB;
module.exports.defaultUri = defaultUri;