const router = require('express').Router();
const batches = require('../controllers/batchController');
router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
router.get('/', batches.list);
router.get('/:id', batches.detail);
router.get('/:id/verify', batches.verify);
router.post('/:id/inspections', batches.inspect);
router.post('/:id/corrections', batches.correct);
module.exports = router;
