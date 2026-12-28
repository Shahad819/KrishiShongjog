const test = require('node:test');
const assert = require('node:assert/strict');
const doctor = require('../services/cropDoctor');
const sharp = require('sharp');

test('External request uses the documented Pl@ntNet format and maps matches and quota', async (t) => {
  const old = process.env.PLANTNET_API_KEY;
  t.after(() => {
    if (old === undefined) delete process.env.PLANTNET_API_KEY;
    else process.env.PLANTNET_API_KEY = old;
  });
  process.env.PLANTNET_API_KEY = '';
  await assert.rejects(doctor.external(Buffer.alloc(1)), { statusCode: 503 });
  process.env.PLANTNET_API_KEY = 'test-key';
  const data = await doctor.external(Buffer.from('sample'), async (url, options) => {
    assert.equal(url.origin + url.pathname, 'https://my-api.plantnet.org/v2/diseases/identify');
    assert.equal(url.searchParams.get('api-key'), 'test-key');
    assert.equal(options.method, 'POST');
    assert.equal(options.body.get('images').type, 'image/jpeg');
    assert.equal(options.body.get('organs'), 'auto');
    return Response.json({
      results: [
        { score: 0.07, name: 'OTHER' },
        { score: 0.91, name: 'APHISP', description: 'Aphis sp.' },
      ],
      remainingIdentificationRequests: 499,
    });
  });
  assert.equal(data.predictions[0].label, 'Aphis sp.');
  assert.equal(data.remaining, 499);
  assert.equal(data.provider, 'external');
  assert.ok(!JSON.stringify(data).includes('test-key'));
  let calls = 0;
  await doctor.external(Buffer.from('sample'), async (url, options) => {
    if (!calls++) return new Response('Missing image', { status: 400 });
    assert.ok(options.body.has('image'));
    return Response.json({ results: [{ name: 'APHISP', score: 0.7 }] });
  });
  assert.equal(calls, 2);
  for (const [status, expected] of [
    [429, 429],
    [401, 503],
    [404, 422],
    [500, 502],
  ]) {
    await assert.rejects(
      doctor.external(Buffer.alloc(1), async () => new Response('', { status })),
      { statusCode: expected },
    );
  }
  await assert.rejects(
    doctor.external(Buffer.alloc(1), async () => Response.json({ results: [] })),
    { statusCode: 422 },
  );
});
test('Model probabilities respect crop and uncertainty', () => {
  const logits = Array(37).fill(0);
  assert.throws(() => doctor.rank(logits, 'Tomato'), { statusCode: 422 });
  logits.fill(5, 28);
  assert.equal(doctor.rank(logits, 'Tomato').uncertain, true);
  logits[29] = 15;
  assert.equal(doctor.rank(logits, 'Tomato').predictions[0].label, 'Early Blight');
});
test('CPU inference on generated pixels and corrupt image rejection', async () => {
  await assert.rejects(doctor.photoBuffer('data:image/png;base64,QUJD'), { statusCode: 400 });
  const photo = await sharp({ create: { width: 224, height: 224, channels: 3, background: '#477238' } })
    .png()
    .toBuffer();
  const bytes = await doctor.photoBuffer('data:image/png;base64,' + photo.toString('base64'));
  const model = await doctor.loadModel();
  try {
    const tensor = new (require('onnxruntime-node').Tensor)(
      'float32',
      new Float32Array(3 * 224 * 224),
      [1, 3, 224, 224],
    );
    const out = await model.run({ image: tensor });
    assert.equal(out.logits.data.length, 37);
    assert.ok(out.logits.data.every(Number.isFinite));
    assert.equal((await sharp(bytes).metadata()).format, 'jpeg');
  } finally {
    await model.release();
  }
});
