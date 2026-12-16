const router = require('express').Router();
const { protect, allowRoles } = require('../middlewares/authMiddleware');
const admin = allowRoles('ADMIN'),
  farmer = allowRoles('FARMER');
const c = require('../controllers/haatController');
router.use(protect, allowRoles('ADMIN', 'FARMER'), (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
router.get('/', c.load);
router.post('/config', admin, c.configure);
router.post('/plan', c.plan);
router.post('/visit', farmer, c.visit);
router.post('/cancel/:id', farmer, c.cancel);
router.post('/report', farmer, c.report);
router.post('/review/:id', admin, c.review);
router.get('/photo/:id', admin, c.photo);
module.exports = router;
