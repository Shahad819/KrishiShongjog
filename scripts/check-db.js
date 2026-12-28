// Use the driver directly so a read-only diagnostic never creates model indexes.
require('dotenv').config({ quiet: true });
const { MongoClient } = require('mongoose').mongo;
const { historyKey, verifyHistory } = require('../services/history');
const { defaultUri } = require('../config/db');

async function check() {
  let client;
  let connected = false;
  try {
    client = new MongoClient(process.env.MONGO_URI || defaultUri, { serverSelectionTimeoutMS: 5000 });
    await client.connect();
    const db = client.db();
    await db.command({ ping: 1 });
    connected = true;
    console.log('MongoDB ping OK. Database:', db.databaseName);
    try { historyKey(); } catch (err) {
      console.error(err.message);
      process.exitCode = 1;
      return;
    }
    let checked = 0;
    let failed = 0;
    function inspect(batch) {
      checked++;
      if (!verifyHistory(batch).valid) {
        failed++;
        if (failed <= 5) console.error('History mismatch for batch:', batch._id);
      }
    }
    for await (const batch of db.collection('deliverybatches').find()) inspect(batch);
    for await (const row of db.collection('croplistings').find(
      { initialBatch: { $exists: true } }, { projection: { initialBatch: 1 } }
    )) inspect(row.initialBatch);
    console.log('Histories checked:', checked, '| Mismatches:', failed);
    if (failed) {
      console.error('Check the HISTORY_KEY from the project that signed these records. Changed records also fail. Keep the key private.');
      process.exitCode = 1;
    }
    if (!checked) console.log('No inspection batches yet. For demo data, run npm.cmd run seed.');
  } catch (err) {
    if (err.code === 18) console.error('MongoDB authentication failed. Check the credentials in your private .env.');
    else if (connected) console.error('MongoDB answered the ping, but reading records failed. Check database read permissions and connectivity.');
    else console.error('MongoDB ping failed. Check MONGO_URI in your .env. For local MongoDB, keep mongod running and check port 27017.');
    process.exitCode = 1;
  } finally {
    if (client) await client.close();
  }
}
check();
