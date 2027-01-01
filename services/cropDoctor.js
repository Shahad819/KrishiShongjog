const path = require('node:path');
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const sharp = require('sharp');
const cfg = require('../ml/calibration.json');
const { check } = require('./settlement');
const modelPath = path.resolve(__dirname, '../ml/convnext_tiny.onnx');
const expectedHash = require('../ml/source.json').sha256;
const crops = [...new Set(cfg.class_to_crop)];
const key = () => process.env.PLANTNET_API_KEY?.trim();
const capabilities = () => ({ crops, external: !!key(), local: fs.existsSync(modelPath) });

async function photoBuffer(photo) {
  check(
    typeof photo === 'string' &&
      photo.length < 7000000 &&
      /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/.test(photo),
    'Choose a JPEG or PNG up to 5 MB.',
  );
  const raw = Buffer.from(photo.split(',')[1], 'base64');
  check(raw.length <= 5000000, 'Image exceeds 5 MB.');
  try {
    const img = sharp(raw, { limitInputPixels: 30000000, failOn: 'error' });
    const meta = await img.metadata();
    if (!['jpeg', 'png'].includes(meta.format) || Math.min(meta.width, meta.height) < 128) throw Error();
    // Rotate first, then re-encode without EXIF or location metadata.
    return await img
      .rotate()
      .resize(1600, 1600, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 94 })
      .toBuffer();
  } catch {
    check(
      false,
      'Upload a readable JPEG or PNG, at least 128 pixels on each side and at most 30 megapixels.',
    );
  }
}
let loading;
async function loadModel() {
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(modelPath)) hash.update(chunk);
  if (hash.digest('hex') !== expectedHash) throw Error('Model checksum mismatch');
  return require('onnxruntime-node').InferenceSession.create(modelPath, {
    executionProviders: ['cpu'],
    intraOpNumThreads: 2,
    interOpNumThreads: 1,
  });
}
function rank(logits, crop) {
  check(
    logits.length === cfg.class_names.length && logits.every(Number.isFinite),
    'Unexpected model output.',
    503,
  );
  const high = Math.max(...logits);
  const all = logits.map((v, i) => ({
    crop: cfg.class_to_crop[i],
    label: cfg.class_names[i].split('_').slice(1).join(' '),
    weight: Math.exp((v - high) / cfg.temperature),
  }));
  const sum = (a) => a.reduce((n, item) => n + item.weight, 0);
  const selected = all.filter((item) => item.crop === crop);
  check(
    sum(selected) >= sum(all) / 2,
    'The photo does not clearly match ' + crop + '. Check the crop or take another close-up.',
    422,
  );
  const predictions = selected
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 3)
    .map((item) => ({ label: item.label, score: item.weight / sum(selected) }));
  return {
    provider: 'local',
    version: 'ConvNeXt-Tiny · 37 classes',
    predictions,
    uncertain: predictions[0].score < cfg.not_sure_threshold || predictions[0].label === 'Miscellaneous',
  };
}
async function local(bytes, crop) {
  check(crops.includes(crop), 'Select Mango, Potato, Rice or Tomato for a local scan.');
  const n = cfg.img_size;
  const pixels = await sharp(bytes)
    .resize(n, n, { fit: 'fill', kernel: 'linear' })
    .toColourspace('srgb')
    .removeAlpha()
    .raw()
    .toBuffer();
  const tensor = new Float32Array(n * n * 3);
  for (let c = 0; c < 3; c++)
    for (let i = 0; i < n * n; i++)
      tensor[c * n * n + i] = (pixels[3 * i + c] / 255 - cfg.mean[c]) / cfg.std[c];
  let out;
  try {
    loading ||= loadModel();
    const session = await loading;
    const { Tensor } = require('onnxruntime-node');
    out = await session.run({ image: new Tensor('float32', tensor, [1, 3, n, n]) });
  } catch (e) {
    loading = null;
    console.error('Local scan failed:', e.message);
    check(false, 'Local model unavailable. Run npm run model:check in the project folder.', 503);
  }
  return rank(Array.from(out.logits.data), crop);
}
async function external(bytes, send = fetch) {
  check(key(), 'Add PLANTNET_API_KEY to the server .env and restart. No photo was sent.', 503);
  const url = new URL('https://my-api.plantnet.org/v2/diseases/identify');
  url.search = new URLSearchParams({ 'api-key': key(), lang: 'en', 'nb-results': '3' });
  function submit(field) {
    const form = new FormData();
    form.append(field, new Blob([bytes], { type: 'image/jpeg' }), 'crop.jpg');
    form.append('organs', 'auto');
    return send(url, { method: 'POST', body: form, signal: AbortSignal.timeout(25000), redirect: 'error' });
  }
  let response, data;
  try {
    response = await submit('images');
    // The API reference uses "images" while its single-file example uses "image".
    // Retry only on an explicit upload-field error, never after a successful scan.
    if (
      response.status === 400 &&
      /unexpected field|missing image|image.*required|no image.*provided/i.test(await response.text())
    ) {
      response = await submit('image');
    }
    if (response.ok) data = await response.json();
  } catch {
    check(false, 'Pl@ntNet could not be reached. Check the internet connection and retry.', 502);
  }
  check(
    response.status !== 429,
    'Pl@ntNet request limit reached. Retry later or choose a supported local crop.',
    429,
  );
  check(
    ![401, 403].includes(response.status),
    'Pl@ntNet rejected the key. Check the server .env and restart.',
    503,
  );
  check(
    ![400, 404, 413, 415, 422].includes(response.status),
    'Pl@ntNet could not identify this photo. Try a clear close-up of the affected area.',
    422,
  );
  check(
    response.ok && Array.isArray(data?.results),
    'Unexpected response from Pl@ntNet. Please retry later.',
    502,
  );
  const predictions = data.results
    .filter(
      (r) => r && typeof r.name === 'string' && Number.isFinite(r.score) && r.score >= 0 && r.score <= 1,
    )
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((r) => ({
      label: String(r.description || r.label || r.name).slice(0, 250),
      code: r.name.slice(0, 40),
      score: r.score,
    }));
  check(predictions.length, 'No match from Pl@ntNet. Try another photo.', 422);
  return {
    provider: 'external',
    version: String(data.version || 'Pl@ntNet'),
    predictions,
    remaining: data.remainingIdentificationRequests,
    uncertain: predictions[0].score < 0.5,
  };
}
module.exports = { capabilities, photoBuffer, local, external, rank, loadModel };
