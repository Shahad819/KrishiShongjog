const Crop = require('../models/Crop');
const MarketBenchmark = require('../models/MarketBenchmark');
const CropListing = require('../models/CropListing');
const BuyerDemandPool = require('../models/BuyerDemandPool');
const BuyerOrder = require('../models/BuyerOrder');
const BuyerReservation = require('../models/BuyerReservation');
const { bangladeshCropCalendar } = require('../data/bangladeshCropCalendar');
const { autoProfitProfiles } = require('../data/krishiBondhuPlanner');
const { scoreCropOpportunity, rankCropOpportunities } = require('../data/krishiBondhuCropSelection');
const { calculateAutoProfit, calculateInputs } = require('../data/krishiBondhuPlanner');

const cropKeyFromName = (crop) => {
  const text = `${crop?.name || ''} ${crop?.bangla_name || ''} ${crop?.crop_id || ''}`.toLowerCase();
  if (/rice|ধান/.test(text)) return 'rice';
  if (/potato|আলু/.test(text)) return 'potato';
  if (/onion|পেঁয়াজ|পেঁয়াজ/.test(text)) return 'onion';
  if (/tomato|টমেটো/.test(text)) return 'tomato';
  return null;
};

async function getMarketSnapshot(cropId, grade) {
  if (!cropId) return null;
  const crop = await Crop.findById(cropId).lean();
  if (!crop) return null;
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const rows = await MarketBenchmark.find({ crop: crop._id, publishedBy: { $type: 'objectId' }, recorded_date: { $gte: since } })
    .sort({ recorded_date: -1, createdAt: -1 }).limit(200).lean();
  const selected = ['A', 'B', 'C'].includes(grade) ? rows.filter(row => row.grade === grade) : rows;
  const latestByGrade = new Map();
  for (const row of selected) if (!latestByGrade.has(row.grade)) latestByGrade.set(row.grade, row);
  const latest = [...latestByGrade.values()];
  return {
    currentPrice: latest.length ? latest.reduce((sum, row) => sum + row.benchmark_price_bdt, 0) / latest.length : null,
    average30Day: selected.length ? selected.reduce((sum, row) => sum + row.benchmark_price_bdt, 0) / selected.length : null,
    recordCount: selected.length,
    latestRecords: latest.map(row => ({ grade: row.grade, price: row.benchmark_price_bdt, date: row.recorded_date, source: row.source || 'Published market benchmark' })),
  };
}

exports.getCrops = async (_req, res, next) => {
  try {
    const crops = await Crop.find({}).sort({ name: 1 }).lean();
    res.json({ data: crops.map(crop => ({ ...crop, plannerKey: cropKeyFromName(crop) })).filter(crop => crop.plannerKey) });
  } catch (err) { next(err); }
};

exports.getMarketHistory = async (req, res, next) => {
  try {
    const crop = await Crop.findById(req.query.cropId).lean();
    if (!crop) return res.status(404).json({ message: 'Crop not found.' });
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const records = await MarketBenchmark.find({ crop: crop._id, publishedBy: { $type: 'objectId' }, recorded_date: { $gte: since } })
      .sort({ recorded_date: -1, createdAt: -1 }).limit(200).lean();
    const grade = ['A', 'B', 'C'].includes(req.query.grade) ? req.query.grade : null;
    const selected = grade ? records.filter(row => row.grade === grade) : records;
    const latestByGrade = new Map();
    for (const row of selected) if (!latestByGrade.has(row.grade)) latestByGrade.set(row.grade, row);
    const latest = [...latestByGrade.values()];
    const currentPrice = latest.length ? latest.reduce((sum, row) => sum + row.benchmark_price_bdt, 0) / latest.length : null;
    const average30Day = selected.length ? selected.reduce((sum, row) => sum + row.benchmark_price_bdt, 0) / selected.length : null;
    res.json({ crop: { id: crop._id, name: crop.name, bangla_name: crop.bangla_name }, grade: grade || 'ALL', currentPrice: currentPrice === null ? null : Number(currentPrice.toFixed(2)), average30Day: average30Day === null ? null : Number(average30Day.toFixed(2)), recordCount: selected.length, latestRecords: latest.map(row => ({ grade: row.grade, price: row.benchmark_price_bdt, date: row.recorded_date, source: row.source || 'Published market benchmark' })), note: selected.length ? 'Uses published benchmark records from the last 30 days. This is observed benchmark data, not a forecast.' : 'No published benchmark data for this crop and period.' });
  } catch (err) { next(err); }
};

exports.calculateProfit = async (req, res, next) => {
  try {
    const crop = await Crop.findById(req.body.cropId).lean();
    if (!crop) return res.status(404).json({ message: 'Choose a valid crop.' });
    const cropKey = cropKeyFromName(crop);
    if (!cropKey) return res.status(400).json({ message: 'Automatic estimate is not available for this crop yet.' });
    const market = await getMarketSnapshot(crop._id, req.body.grade);
    const result = calculateAutoProfit({ cropKey, areaHa: Number(req.body.areaHa || 0.404685642) }, market);
    res.json({ data: result });
  } catch (err) { res.status(400).json({ message: err.message || 'Could not calculate crop profitability.' }); }
};

exports.calculateInputs = async (req, res, next) => {
  try {
    const areaHa = req.body.areaHa ?? (Number(req.body.areaAcres || 1) * 0.404685642);
    res.json({ data: calculateInputs({ cropKey: req.body.cropKey, areaHa, soilClass: 'medium' }) });
  }
  catch (err) { res.status(400).json({ message: err.message || 'Could not calculate crop inputs.' }); }
};


// Recommend what to plant next using marketplace demand, published market
// benchmarks, reference planting windows and historical production-cost data.
// Scores are transparent heuristics, not trained AI or future-price forecasts.
exports.getCropOpportunities = async (req, res, next) => {
  try {
    const crops = await Crop.find({}).sort({ name: 1 }).lean();
    const month = new Date().getMonth() + 1;
    const listingRows = await CropListing.aggregate([
      { $match: { status: 'AVAILABLE', available_kg: { $gt: 0 } } },
      { $group: { _id: '$crop', availableKg: { $sum: '$available_kg' }, listingCount: { $sum: 1 } } },
    ]);
    const listingByCrop = new Map(listingRows.map(row => [String(row._id), row]));
    const [pools, auctionHistory, reservationHistory] = await Promise.all([
      BuyerDemandPool.find({ status: { $in: ['OPEN', 'READY_TO_LOCK'] } })
        .populate({ path: 'listing', select: 'crop available_kg status', match: { status: 'AVAILABLE' } }).lean(),
      BuyerOrder.aggregate([
        { $match: { status: { $in: ['MATCHED', 'PARTIAL_FILL', 'RETAIL_ACCEPTED'] }, filled_kg: { $gt: 0 } } },
        { $group: { _id: '$crop', totalQuantityKg: { $sum: '$filled_kg' }, transactionCount: { $sum: 1 }, buyers: { $addToSet: '$buyer' }, latestPurchaseAt: { $max: '$updatedAt' } } },
      ]),
      BuyerReservation.aggregate([
        { $match: { status: 'CONFIRMED' } },
        { $lookup: { from: 'croplistings', localField: 'listing', foreignField: '_id', as: 'listingDoc' } },
        { $unwind: '$listingDoc' },
        { $group: { _id: '$listingDoc.crop', totalQuantityKg: { $sum: '$quantity_kg' }, transactionCount: { $sum: 1 }, buyers: { $addToSet: '$buyer' }, latestPurchaseAt: { $max: '$confirmed_at' } } },
      ]),
    ]);
    const historyByCrop = new Map();
    for (const row of [...auctionHistory, ...reservationHistory]) {
      if (!row._id) continue;
      const key = String(row._id);
      const current = historyByCrop.get(key) || { totalQuantityKg: 0, transactionCount: 0, buyers: new Set(), latestPurchaseAt: null };
      current.totalQuantityKg += Number(row.totalQuantityKg || 0);
      current.transactionCount += Number(row.transactionCount || 0);
      for (const buyerId of row.buyers || []) if (buyerId) current.buyers.add(String(buyerId));
      if (row.latestPurchaseAt && (!current.latestPurchaseAt || row.latestPurchaseAt > current.latestPurchaseAt)) current.latestPurchaseAt = row.latestPurchaseAt;
      historyByCrop.set(key, current);
    }
    const demandByCrop = new Map();
    for (const pool of pools) {
      if (!pool.listing?.crop) continue;
      const key = String(pool.listing.crop);
      const current = demandByCrop.get(key) || { count: 0, quantityKg: 0 };
      current.count += 1;
      current.quantityKg += Math.max(0, Number(pool.minimum_quantity_kg || 0) - Number(pool.total_quantity_kg || 0));
      demandByCrop.set(key, current);
    }
    const opportunities = [];
    for (const crop of crops) {
      const cropKey = cropKeyFromName(crop);
      if (!cropKey || !autoProfitProfiles[cropKey]) continue;
      const calendar = bangladeshCropCalendar.find(item => {
        const text = `${item.cropName} ${item.cropNameBn}`.toLowerCase();
        return (cropKey === 'rice' && /rice|ধান/.test(text)) || (cropKey === 'potato' && /potato|আলু/.test(text)) || (cropKey === 'onion' && /onion|পেঁয়াজ|পেঁয়াজ/.test(text)) || (cropKey === 'tomato' && /tomato|টমেটো/.test(text));
      });
      const plantingMonths = [...new Set((calendar?.seasons || []).flatMap(season => season.plantingMonths || []))];
      const demand = demandByCrop.get(String(crop._id)) || { count: 0, quantityKg: 0 };
      const listing = listingByCrop.get(String(crop._id)) || { availableKg: 0 };
      const rawHistory = historyByCrop.get(String(crop._id)) || { totalQuantityKg: 0, transactionCount: 0, buyers: new Set(), latestPurchaseAt: null };
      const purchaseHistory = { totalQuantityKg: rawHistory.totalQuantityKg, transactionCount: rawHistory.transactionCount, uniqueBuyers: rawHistory.buyers.size, latestPurchaseAt: rawHistory.latestPurchaseAt };
      opportunities.push(scoreCropOpportunity({
        crop, cropKey, demandPoolCount: demand.count, demandQuantityKg: demand.quantityKg,
        availableListingKg: listing.availableKg, purchaseHistory, plantingMonths, month,
      }));
    }
    const ranked = rankCropOpportunities(opportunities);
    res.json({
      generatedAt: new Date().toISOString(), month, monthName: new Date(2000, month - 1, 1).toLocaleString('en', { month: 'long' }),
      recommendations: ranked,
      method: 'Transparent rules-based opportunity score: planting season (25 points), open buyer demand (15), demand-versus-listing balance (10), unique historical buyers (25), and project purchase history (25). Buyer count and purchase volume/frequency are scored separately. Latest benchmark prices are not used in this recommendation.',
      limitations: 'This is a decision-support ranking, not a trained AI/ML model and not a future-price prediction. Marketplace demand reflects current project records only; absent data is not evidence of no real-world demand. Confirm local planting suitability, seed availability, soil, irrigation and advice from DAE before planting.',
    });
  } catch (err) { next(err); }
};
