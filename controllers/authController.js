
const jwt = require('jsonwebtoken');
const User = require('../models/User');

// POST /api/v1/auth/login
// Demo login using a registered mobile number.
// Phone ownership is not verified by OTP or password yet.
exports.login = async (req, res, next) => {
  try {
    const phone = String(req.body.phone || '').trim();

    if (!phone) {
      return res.status(400).json({
        status: 'error',
        message: 'Please enter your mobile number.',
      });
    }

    if (!process.env.JWT_SECRET) {
      return res.status(500).json({
        status: 'error',
        message: 'JWT configuration is missing on the server.',
      });
    }

    const user = await User.findOne({ phone }).select(
      'user_id name role phone district village'
    );

    if (!user) {
      return res.status(404).json({
        status: 'error',
        message: 'No account found with this mobile number. Please sign up first.',
      });
    }

    if (!['FARMER', 'BUYER', 'ADMIN'].includes(user.role)) {
      return res.status(403).json({
        status: 'error',
        message: 'This account does not have dashboard access.',
      });
    }

    const token = jwt.sign(
      { id: user._id },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    return res.status(200).json({
      status: 'ok',
      message: 'Login successful.',
      token,
      data: {
        user_id: user.user_id,
        _id: user._id,
        name: user.name,
        phone: user.phone,
        role: user.role,
        district: user.district,
        village: user.village || '',
      },
    });
  } catch (error) {
    next(error);
  }
};
