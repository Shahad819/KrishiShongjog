// Run once per installation. Preserve the key that verifies existing histories.
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const root = path.resolve(__dirname, '..');
try {
  const template = fs.readFileSync(path.join(root, '.env.example'), 'utf8');
  const content = template.replace(/^HISTORY_KEY=$/m, 'HISTORY_KEY=' + randomBytes(32).toString('hex'));
  fs.writeFileSync(path.join(root, '.env'), content, { flag: 'wx', mode: 0o600 });
  console.log('Created .env with a private history key. Keep a backup of this file.');
} catch (err) {
  if (err.code !== 'EEXIST') throw err;
  console.log('Using your existing .env.');
}
