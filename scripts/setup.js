// Run once per installation. Preserve the key that verifies existing histories.
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const root = path.resolve(__dirname, '..');
const fresh = process.argv.includes('--fresh');
try {
  const template = fs.readFileSync(path.join(root, '.env.example'), 'utf8');
  let content = template.replace(/^HISTORY_KEY=$/m, 'HISTORY_KEY=' + randomBytes(32).toString('hex'));
  content = content.replace(/^JWT_SECRET=$/m, 'JWT_SECRET=' + randomBytes(32).toString('hex'));
  const database = fresh && 'shashyasetu_demo_' + randomBytes(8).toString('hex');
  if (fresh) content = content.replace(/^MONGO_URI=.*$/m, 'MONGO_URI=mongodb://127.0.0.1:27017/' + database);
  fs.writeFileSync(path.join(root, '.env'), content, { flag: 'wx', mode: 0o600 });
  if (fresh) console.log('New local demo database: ' + database);
  console.log('Created .env with a private history key. Keep a backup of this file.');
} catch (err) {
  if (err.code !== 'EEXIST') throw err;
  if (fresh) {
    console.error('This folder already has a .env. To start fresh, extract the ZIP in a new folder and run setup:fresh there.');
    process.exitCode = 1;
  } else {
    console.log('Using your existing .env.');
  }
}
