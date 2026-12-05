
const express = require('express');
const router = express.Router();

const farmerController = require('../controllers/farmerController');

// Feature 1: Farmer registration
router.post('/register', farmerController.registerFarmer);

// Feature 1: Check existing farmer by phone
router.get('/check/:phone', farmerController.checkFarmer);

module.exports = router;

