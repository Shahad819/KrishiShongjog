
const express = require('express');
const router = express.Router();

const buyerController = require('../controllers/buyerController');

router.post('/register', buyerController.registerBuyer);
router.get('/check/:phone', buyerController.checkBuyer);
module.exports = router;
