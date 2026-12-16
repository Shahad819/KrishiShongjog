const router = require('express').Router();
const { protect, allowRoles } = require('../middlewares/authMiddleware');
const c = require('../controllers/receiptController');
const hub = allowRoles('ADMIN', 'HUB_MANAGER');
const buyer = allowRoles('BUYER');
router.use(protect, (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
router.param('id', (req, res, next, id) => (/^[a-f0-9]{24}$/.test(id) ? next() : res.sendStatus(400)));
router.get('/', c.list);
router.get('/freshness', hub, c.freshness);
router.post('/', hub, c.issue);
router.post('/:id/decision', allowRoles('FARMER'), c.decide);
router.post('/:id/code', hub, c.code);
router.post('/:id/deliver', buyer, c.deliver);
router.post('/:id/dispute', buyer, c.dispute);
module.exports = router;
