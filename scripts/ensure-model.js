// Small distribution. Verify the pretrained model before installing it.
const fs = require('node:fs');
const path = require('node:path');
const { pipeline } = require('node:stream/promises');
const { createHash, randomUUID } = require('node:crypto');
const { url, sha256 } = require('../ml/source.json');
const file = path.resolve(__dirname, '../ml/convnext_tiny.onnx');
async function verify(source) {
  const hash = createHash('sha256');
  for await (const block of fs.createReadStream(source)) hash.update(block);
  if (hash.digest('hex') !== sha256) throw Error('Model checksum failed.');
}
async function download(address) {
  const tmp = file + '.' + randomUUID() + '.part';
  try {
    const response = await fetch(address, { signal: AbortSignal.timeout(600000) });
    if (!response.ok) throw Error('Model download returned HTTP ' + response.status);
    await pipeline(response.body, fs.createWriteStream(tmp, { flags: 'wx' }));
    await verify(tmp);
    fs.renameSync(tmp, file);
    console.log('Local model downloaded and verified.');
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}
async function ensure() {
  if (fs.existsSync(file)) {
    await verify(file);
    console.log('Local model verified.');
    return;
  }
  console.log('Downloading pretrained CPU model (111 MB). Keep the terminal open.');
  try {
    await download(url);
  } catch (err) {
    console.warn(err.message, 'Trying the repository default branch with the same checksum.');
    await download(url.replace(/\/resolve\/[a-f0-9]{40}\//, '/resolve/main/'));
  }
}
ensure().catch((e) => {
  console.error(e.message, 'Local scans unavailable. Check your connection and run npm.cmd run model:fetch again. See START-HERE.md.');
  if (!process.argv.includes('--optional')) process.exitCode = 1;
});
