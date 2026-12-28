const express = require('express');
const router = express.Router();
const controller = require('../controllers/sharedDeliveryController');
const { protect, allowRoles } = require('../middlewares/authMiddleware');

router.get('/my-tracking', protect, allowRoles('BUYER'), controller.getMyTracking);
router.post('/:deliveryId/pay-transport', protect, allowRoles('BUYER'), controller.payDeliveryCharge);
router.get('/farmer-tracking', protect, allowRoles('FARMER'), controller.getFarmerTracking);
router.use(protect, allowRoles('ADMIN', 'HUB_MANAGER'));
router.get('/planning-data', controller.getPlanningData);
router.post('/plan', controller.createPlan);
router.patch('/:deliveryId/start', controller.startDelivery);

module.exports = router;
