const doctor = require('../services/cropDoctor');
(async () => {
  const session = await doctor.loadModel();
  const shape = session.outputMetadata[0].shape;
  if (shape.at(-1) !== 37) throw Error('Expected 37 output classes.');
  console.log('Local model verified. CPU ready for', doctor.capabilities().crops.join(', '));
  await session.release();
})().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
