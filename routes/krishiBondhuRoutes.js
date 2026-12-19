const express = require('express');
const router = express.Router();
const { protect, allowRoles } = require('../middlewares/authMiddleware');
const controller = require('../controllers/krishiBondhuController');
router.get('/knowledge', protect, allowRoles('FARMER', 'ADMIN'), controller.knowledge);
module.exports = router;
