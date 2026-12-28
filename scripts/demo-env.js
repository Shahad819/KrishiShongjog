const fs = require('node:fs');
const path = require('node:path');
if (!fs.existsSync(path.join(__dirname, '..', '.env'))) process.argv.push('--fresh');
require('./setup');
