const express = require('express');
const router = express.Router();
const commerceController = require('../controllers/commerceController');

router.get('/meta', commerceController.getMeta);
router.get('/overview', commerceController.getOverview);

router.get('/cart', commerceController.getCart);
router.post('/cart/items', commerceController.addToCart);
router.patch('/cart/items/:listingId', commerceController.updateCartItem);
router.delete('/cart/items/:listingId', commerceController.removeCartItem);
router.delete('/cart', commerceController.clearCart);

router.post('/checkout', commerceController.checkout);
router.post('/orders/:orderId/pay', commerceController.retryPayment);
router.post('/orders/:orderId/refund', commerceController.refundOrder);
router.post('/orders/:orderId/settle', commerceController.settleOrder);

module.exports = router;