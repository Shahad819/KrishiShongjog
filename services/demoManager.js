const User = require('../models/User');

const localAddresses = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const localNames = new Set(['localhost', '127.0.0.1', '[::1]']);
async function demoManager(req) {
  if (process.env.LOCAL_DEMO_MANAGER !== 'true' || !localAddresses.has(req.socket.remoteAddress)
      || !localNames.has(req.hostname)) return null;
  // Require same-origin browser writes. Command-line tests have no Origin.
  if (req.headers.origin) {
    try {
      const origin = new URL(req.headers.origin);
      if (!localNames.has(origin.hostname) || origin.host !== req.headers.host) return null;
    } catch { return null; }
  }
  if (process.env.REQUIRE_MANAGER_LOGIN === 'true') {
    try {
      const token = req.headers.authorization?.split(' ')[1];
      const {id} = require('jsonwebtoken').verify(token,process.env.JWT_SECRET);
      return await User.findOne({_id:id, role:{$in:['ADMIN','HUB_MANAGER']}}).select('name user_id').lean();
    } catch { return null; }
  }
  return User.findOne({ user_id: 'DEMO-MINA', role: 'HUB_MANAGER' }).select('name user_id').lean();
}
module.exports = demoManager;
