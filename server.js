require('dotenv').config();
const http = require('http');
const path = require('node:path');
const { historyKey } = require('./services/history');
const express = require('express');
const cors = require('cors');
const { Server } = require('socket.io');
const marketRoutes = require('./routes/marketRoutes');
const farmerRoutes = require('./routes/farmerRoutes');
const weatherRoutes = require('./routes/weatherRoutes');
const batchRoutes = require('./routes/batchRoutes');
const auctionRoutes = require('./routes/auctionRoutes');

const connectDB = require('./config/db');
const CropListing = require('./models/CropListing');
const errorHandler = require('./middlewares/errorHandler');

const commerceRoutes = require('./routes/commerceRoutes');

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
app.use(express.json());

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
app.use('/api/v1/batches', batchRoutes);
app.use('/api/v1/auctions', auctionRoutes);
app.use('/api/v1/commerce', commerceRoutes);
app.use('/api/v1/weather', weatherRoutes);
app.use('/api', (_req, res) => res.status(404).json({ message: 'Unknown API route.' }));

// Serve the built React app and deep links from one address on laptop and phone.
const dist = path.join(__dirname, 'frontend', 'dist');
app.use(express.static(dist));
app.get(
  ['/', '/market', '/cart', '/weather', '/farmer', '/basic-phone', '/pickup-map', '/auctions', '/financial', '/batches', '/batches/:id'],
  (_req, res) => {
    res.sendFile(path.join(dist, 'index.html'));
  }
);
app.use(errorHandler);

io.on('connection', (socket) => {
  console.log(`Socket connected: ${socket.id}`);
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
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
      throw new Error('PUBLIC_APP_URL must be an HTTP(S) origin, e.g. http://192.168.1.42:5000');
    }
  }
  await connectDB();
  server.listen(port, host, () => console.log('Server running on http://' + host + ':' + server.address().port));
}
server.on('error', err => { console.error(err.message); process.exit(1); });
start().catch(err => { console.error('Startup failed:', err.message); process.exit(1); });