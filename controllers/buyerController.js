
const User = require('../models/User');
const Counter = require('../models/Counter');

// POST /api/v1/buyers/register
exports.registerBuyer = async (req, res, next) => {
  try {
    const { name, phone, district } = req.body;

    if (!name || !phone || !district) {
      return res.status(400).json({
        status: 'error',
        message: 'Name, phone and district are required.',
      });
    }

    const cleanName = String(name).trim();
    const cleanPhone = String(phone).trim();
    const cleanDistrict = String(district).trim();

    if (!/^[0-9+\-\s]{8,20}$/.test(cleanPhone)) {
      return res.status(400).json({
        status: 'error',
        message: 'Please provide a valid phone number.',
      });
    }

    const existingUser = await User.findOne({
      phone: cleanPhone,
    });

    if (existingUser) {
      return res.status(409).json({
        status: 'error',
        message: 'This phone number is already registered.',
      });
    }

    const user_id = await Counter.getNextId('userId', 'USER');

    const buyer = await User.create({
      user_id,
      name: cleanName,
      role: 'BUYER',
      phone: cleanPhone,
      district: cleanDistrict,
    });

    return res.status(201).json({
      status: 'ok',
      message: 'Buyer registered successfully.',
      data: buyer,
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({
        status: 'error',
        message: 'This phone number or user ID already exists.',
      });
    }

    next(err);
  }
};

// GET /api/v1/buyers/check/:phone
// Find a registered buyer using their mobile number.
exports.checkBuyer = async (req, res, next) => {
  try {
    const phone = String(req.params.phone).trim();

    const buyer = await User.findOne({
      phone,
      role: 'BUYER',
    }).select('user_id name phone district role');

    if (!buyer) {
      return res.status(404).json({
        status: 'error',
        registered: false,
        message: 'Buyer not found. Please register first.',
      });
    }

    return res.status(200).json({
      status: 'ok',
      registered: true,
      data: buyer,
    });
  } catch (err) {
    next(err);
  }
};