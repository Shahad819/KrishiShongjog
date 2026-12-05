function errorHandler(err, req, res, next) {
  console.error(err.stack || err.message);
  res.status(err.statusCode || 500).json({
    status: 'error',
    message: err.message || 'Internal Server Error',
  });
}

module.exports = errorHandler;