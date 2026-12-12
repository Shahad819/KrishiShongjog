
const jwt = require('jsonwebtoken');
const User = require('../models/User');

// Verify the JWT and load the authenticated user from MongoDB.
exports.protect = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        status: 'error',
        message: 'Authentication required. Please log in.',
      });
    }

    const token = authHeader.split(' ')[1];

    if (!token) {
      return res.status(401).json({
        status: 'error',
        message: 'Invalid authentication token.',
      });
    }

    if (!process.env.JWT_SECRET) {
      return res.status(500).json({
        status: 'error',
        message: 'JWT configuration is missing on the server.',
      });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    const user = await User.findById(decoded.id).select(
      '_id user_id name role phone district village'
    );

    if (!user) {
      return res.status(401).json({
        status: 'error',
        message: 'The account associated with this token no longer exists.',
      });
    }

    req.user = user;
    next();
  } catch (error) {
    if (
      error.name === 'JsonWebTokenError' ||
      error.name === 'TokenExpiredError'
    ) {
      return res.status(401).json({
        status: 'error',
        message: 'Your login session is invalid or expired. Please log in again.',
      });
    }

    next(error);
  }
};

// Restrict an endpoint to specific authenticated roles.
exports.allowRoles = (...roles) => {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({
        status: 'error',
        message: 'You do not have permission to perform this action.',
      });
    }

    next();
  };
};
