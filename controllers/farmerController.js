
const User = require('../models/User');
const Counter = require('../models/Counter');

// POST /api/v1/farmers/register
exports.registerFarmer = async (req, res, next) => {
  try {
    const {
      name,
      phone,
      village,
      district,
      registration_method,
      voice_answers_bn,
      voice_answers_en,
    } = req.body;

    // Validate required information
    if (!name || !phone || !district) {
      return res.status(400).json({
        status: 'error',
        message: 'Name, phone and district are required.',
      });
    }

    const cleanPhone = String(phone).trim();
    const cleanName = String(name).trim();

    if (!/^[0-9+\-\s]{8,20}$/.test(cleanPhone)) {
      return res.status(400).json({
        status: 'error',
        message: 'Please provide a valid phone number.',
      });
    }

    const method = registration_method || 'TYPED';

    if (!['TYPED', 'VOICE'].includes(method)) {
      return res.status(400).json({
        status: 'error',
        message: 'Registration method must be TYPED or VOICE.',
      });
    }

    // Prevent duplicate phone registration
    const existingFarmer = await User.findOne({
      phone: cleanPhone,
    });

    if (existingFarmer) {
      return res.status(409).json({
        status: 'error',
        message: 'This phone number is already registered.',
      });
    }

    // Reuse the existing project ID generator
    const user_id = await Counter.getNextId('userId', 'USER');

    // Save farmer in the existing User collection
    const farmer = await User.create({
      user_id,
      name: cleanName,
      role: 'FARMER',
      phone: cleanPhone,
      district: String(district).trim(),
      village: village ? String(village).trim() : '',
      registration_method: method,
      voice_answers_bn: voice_answers_bn || {},
      voice_answers_en: voice_answers_en || {},
    });

    return res.status(201).json({
      status: 'ok',
      message: 'Farmer registered successfully.',
      data: farmer,
    });
  } catch (err) {
    // Handle duplicate phone or user ID
    if (err.code === 11000) {
      return res.status(409).json({
        status: 'error',
        message: 'This phone number or user ID already exists.',
      });
    }

    next(err);
  }
};



// GET /api/v1/farmers/check/:phone
exports.checkFarmer = async (req, res, next) => {
  try {
    const phone = String(req.params.phone).trim();

    const farmer = await User.findOne({
      phone,
      role: 'FARMER',
    }).select('user_id name phone village district');

    if (!farmer) {
      return res.status(404).json({
        status: 'error',
        registered: false,
        message: 'Farmer not found.',
      });
    }

    return res.status(200).json({
      status: 'ok',
      registered: true,
      data: farmer,
    });
  } catch (err) {
    next(err);
  }
};
