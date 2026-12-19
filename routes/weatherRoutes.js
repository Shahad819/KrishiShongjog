const express = require('express');
const router = express.Router();
const weatherController = require('../controllers/weatherController');

router.get('/meta', weatherController.getMeta);
router.get('/advisories', weatherController.getAdvisories);
router.post('/advisories/generate', weatherController.generateAdvisory);
router.post('/advisories/:advisoryId/decision', weatherController.recordDecision);
router.get('/demand-pool-confirmations', weatherController.getDemandPoolConfirmations);

module.exports = router;