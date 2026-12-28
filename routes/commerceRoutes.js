const express = require('express');
const router = express.Router();
const commerceController = require('../controllers/commerceController');
const { protect, allowRoles } = require('../middlewares/authMiddleware');
router.use(protect);
const bindBuyer = (req, _res, next) => {
  req.body = req.body || {};
  req.body.buyerId = String(req.user._id);

  next();
};

router.get('/meta', allowRoles('BUYER'), commerceController.getMeta);
router.get('/overview', allowRoles('ADMIN', 'HUB_MANAGER'), commerceController.getOverview);

router.get('/cart', allowRoles('BUYER'), bindBuyer, commerceController.getCart);
router.post('/cart/items', allowRoles('BUYER'), bindBuyer, commerceController.addToCart);
router.patch('/cart/items/:listingId', allowRoles('BUYER'), bindBuyer, commerceController.updateCartItem);
router.delete('/cart/items/:listingId', allowRoles('BUYER'), bindBuyer, commerceController.removeCartItem);
router.delete('/cart', allowRoles('BUYER'), bindBuyer, commerceController.clearCart);

router.post('/checkout', allowRoles('BUYER'), bindBuyer, commerceController.checkout);
router.post('/orders/:orderId/pay', allowRoles('ADMIN', 'HUB_MANAGER'), commerceController.retryPayment);
router.post('/orders/:orderId/refund', allowRoles('ADMIN', 'HUB_MANAGER'), commerceController.refundOrder);
router.post('/orders/:orderId/settle', allowRoles('ADMIN', 'HUB_MANAGER'), commerceController.settleOrder);

module.exports = router;