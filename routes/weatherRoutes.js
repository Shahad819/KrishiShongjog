const express = require('express');
const router = express.Router();
const weatherController = require('../controllers/weatherController');
const { protect, allowRoles } = require('../middlewares/authMiddleware');

router.use(protect, allowRoles('FARMER', 'ADMIN', 'HUB_MANAGER'));

router.get('/meta', weatherController.getMeta);
router.get('/advisories', weatherController.getAdvisories);
router.get('/advisories/:advisoryId/eligible-listings', weatherController.getEligibleListings);
router.post('/advisories/generate', weatherController.generateAdvisory);
router.post('/advisories/:advisoryId/decision', allowRoles('FARMER'), weatherController.recordDecision);

// Integration hook (canonical + plural alias).
router.get('/demand-pool-confirmation', weatherController.getDemandPoolConfirmations);
router.get('/demand-pool-confirmations', weatherController.getDemandPoolConfirmations);

module.exports = router;