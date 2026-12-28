require('dotenv').config();
const http = require('http');
const path = require('node:path');
const { historyKey } = require('./services/history');
const express = require('express');
const cors = require('cors');
const { Server } = require('socket.io');
const marketRoutes = require('./routes/marketRoutes');
const farmerRoutes = require('./routes/farmerRoutes');
const buyerRoutes = require('./routes/buyerRoutes');
const batchRoutes = require('./routes/batchRoutes');
// New buyer reservation and demand pool feature routes.
const buyerReservationRoutes = require('./routes/buyerReservationRoutes');
const buyerDemandPoolRoutes = require('./routes/buyerDemandPoolRoutes');
const priceLockRoutes = require('./routes/priceLockRoutes');
const farmerPoolConfirmationRoutes = require('./routes/farmerPoolConfirmationRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const authRoutes = require('./routes/authRoutes');
const sharedDeliveryRoutes = require('./routes/sharedDeliveryRoutes');
// Static Bangladesh crop calendar and farmer crop-opportunity tools.
const cropCalendarRoutes = require('./routes/cropCalendarRoutes');
const farmerOpportunityRoutes = require('./routes/farmerOpportunityRoutes');
const commerceRoutes = require('./routes/commerceRoutes');
const weatherRoutes = require('./routes/weatherRoutes');
const ratingRoutes = require('./routes/ratingRoutes');

const connectDB = require('./config/db');
const CropListing = require('./models/CropListing');
const errorHandler = require('./middlewares/errorHandler');

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: process.env.CLIENT_URL || 'http://localhost:5173',
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
  },
});

app.set('io', io);
app.use(cors({ origin: process.env.CLIENT_URL || 'http://localhost:5173' }));
app.use('/api/v1/receipts/retail/:id/dispute',express.json({limit:'3mb'}));
app.use('/api/v1/receipts/:id/dispute', express.json({ limit: '3mb' }));
app.use('/api/v1/haat/report',express.json({limit:'2mb'}));
app.use('/api/v1/crop-disease',require('./routes/cropDoctorRoutes'));
app.use(express.json());
app.use('/api/v1/haat',require('./routes/haatRoutes'));
// Serialize changes to shared stock on this single-process demo server.
let inventory = Promise.resolve();
app.use((req, res, next) => {
  if (
    req.method !== 'POST' ||
    !/^\/api\/v1\/(receipts|commerce|auctions|buyer-reservations|price-locks|batches|buyer-demand-pools)\b/.test(req.path)
  )
    return next();
  inventory = inventory.then(
    () =>
      new Promise((done) => {
        if (res.destroyed) return done();
        res.once('finish', done);
        res.once('close', done);
        next();
      }),
  );
});
app.use('/api/v1/receipts', require('./routes/receiptRoutes'));
app.use('/api/v1/auctions', require('./routes/auctionRoutes'));

// Health check
app.get('/api/v1/health', async (req, res, next) => {
  try {
    const listingsCount = await CropListing.countDocuments();

    res.json({
      status: 'ok',
      service: 'ShashyaSetu BD API',
      database: 'mongodb-connected',
      listingsCount,
      serverTime: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
});

app.use('/api/v1/market', marketRoutes);

app.use('/api/v1/farmers', farmerRoutes);
app.use('/api/v1/buyers', buyerRoutes);
app.use('/api/v1/batches', batchRoutes);
// New buyer reservation and price-lock APIs.
app.use('/api/v1/buyer-reservations', buyerReservationRoutes);
app.use('/api/v1/buyer-demand-pools', buyerDemandPoolRoutes);
app.use('/api/v1/price-locks', priceLockRoutes);
app.use('/api/v1/farmer-pool-confirmations', farmerPoolConfirmationRoutes);
// Farmer notification APIs
app.use('/api/v1/notifications', notificationRoutes);
app.use('/api/v1/auth', authRoutes);
// OSRM-backed shared truck delivery planning.
app.use('/api/v1/shared-deliveries', sharedDeliveryRoutes);
app.use('/api/v1/crop-calendar', cropCalendarRoutes);
app.use('/api/v1/farmer-opportunities', farmerOpportunityRoutes);
// Teammate modules: retail commerce/escrow and Open-Meteo harvest advisory.
app.use('/api/v1/commerce', commerceRoutes);
app.use('/api/v1/weather', weatherRoutes);
// Marketplace trust scores and admin-only verified rating reports.
app.use('/api/v1/ratings', ratingRoutes);

app.use('/api', (_req, res) => res.status(404).json({ message: 'Unknown API route.' }));

// Serve the built React app and deep links from one address on laptop and phone.
const dist = path.join(__dirname, 'frontend', 'dist');
app.use(express.static(dist));
app.get(
  [
    '/login',
    '/signup',
    '/hub-dashboard',
    '/admin-dashboard',
    '/buyer-dashboard',
    '/farmer-dashboard',
    '/farm-intelligence',
    '/what-should-i-grow-next',
    '/farmer-recommendations',
    '/what-should-i-grow-next',
    '/farmer-notification',
    '/reservations',
    '/demand-pools',
    '/receipts',
    '/receipts/:id',
    '/freshness',
    '/',
    '/market',
    '/cart',
    '/my-deliveries',
    '/farmer',
    '/basic-phone',
    '/haat',
    '/shared-deliveries',
    '/crop-doctor',
    '/weather',
    '/farmer-notification',
    '/auctions',
    '/financial',
    '/batches',
    '/batches/:id',
  ],
  (_req, res) => {
    res.sendFile(path.join(dist, 'index.html'));
  },
);
app.use(errorHandler);

io.on('connection', (socket) => {
  console.log(`Socket connected: ${socket.id}`);

  // Allow a logged-in user to receive their own live notifications.
  socket.on('joinNotifications', (userId) => {
    if (typeof userId === 'string' && /^[a-f\d]{24}$/i.test(userId)) {
      socket.join(`user:${userId}`);
    }
  });

  socket.on('disconnect', () => {
    console.log(`Socket disconnected: ${socket.id}`);
  });
});

const port = Number(process.env.PORT ?? 5000);
const host = process.env.HOST || '127.0.0.1';
async function start() {
  historyKey();
  if (process.env.PUBLIC_APP_URL) {
    const url = new URL(process.env.PUBLIC_APP_URL);
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.pathname !== '/' ||
      url.search ||
      url.hash
    ) {
      throw new Error('PUBLIC_APP_URL must be an HTTP(S) origin, e.g. http://192.168.1.42:5000');
    }
  }
  await connectDB();
  const {Visit,Report}=require('./models/Haat');
  await Promise.all([Visit.init(),Report.init(),require('./services/haat').settings()]);
  // Finish the unique source index before accepting the first receipt.
  await require('./models/PriceReceipt').init();
  server.listen(port, host, () =>
    console.log('Server running on http://' + host + ':' + server.address().port),
  );
}
server.on('error', (err) => {
  console.error(err.message);
  process.exit(1);
});
start().catch((err) => {
  console.error('Startup failed:', err.message);
  process.exit(1);
});
