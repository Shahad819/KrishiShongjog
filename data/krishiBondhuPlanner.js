// Planning reference values based on BARC Fertilizer Recommendation Guide 2024.
// Nutrient rates are kg/ha, using BARC FRG-2024 soil-test-class range midpoints.
// Water depth values are editable starting assumptions per irrigation event, not forecasts.
const cropProfiles = {
  rice: { label: 'Rice (Boro reference)', labelBn: 'ধান (বোরো রেফারেন্স)', nutrientsBySoil: { optimum: { n: 29, p: 3, k: 20, s: 3 }, medium: { n: 87.5, p: 9.5, k: 60.5, s: 9.5 }, low: { n: 145.5, p: 15.5, k: 100.5, s: 15.5 }, 'very-low': { n: 203.5, p: 21.5, k: 140.5, s: 21.5 } }, organic_t_ha: 2, irrigationDepthMm: 50, waterNote: 'Rice water management varies by season, soil and alternate wetting/drying practice.' },
  potato: { label: 'Potato', labelBn: 'আলু', nutrientsBySoil: { optimum: { n: 22.5, p: 5, k: 22.5, s: 2.5 }, medium: { n: 68, p: 15.5, k: 68, s: 8 }, low: { n: 113, p: 25.5, k: 113, s: 13 }, 'very-low': { n: 158, p: 35.5, k: 158, s: 18 } }, organic_t_ha: 3, irrigationDepthMm: 30, waterNote: 'Keep soil moisture even during tuber formation; avoid waterlogging.' },
  onion: { label: 'Onion', labelBn: 'পেঁয়াজ', nutrientsBySoil: { optimum: { n: 15, p: 5, k: 12.5, s: 5 }, medium: { n: 45.5, p: 15.5, k: 38, s: 15.5 }, low: { n: 75.5, p: 25.5, k: 63, s: 25.5 }, 'very-low': { n: 105.5, p: 35.5, k: 88, s: 35.5 } }, organic_t_ha: 5, irrigationDepthMm: 25, waterNote: 'Shallow-rooted onion needs careful, frequent moisture management; avoid standing water.', potassiumProduct: 'SOP' },
  tomato: { label: 'Tomato (winter reference)', labelBn: 'টমেটো (শীতকালীন রেফারেন্স)', nutrientsBySoil: { optimum: { n: 20, p: 7.5, k: 12.5, s: 3.5 }, medium: { n: 60.5, p: 23, k: 38, s: 11 }, low: { n: 100.5, p: 38, k: 63, s: 18 }, 'very-low': { n: 140.5, p: 53, k: 88, s: 25 } }, organic_t_ha: 5, irrigationDepthMm: 30, waterNote: 'Maintain steady moisture around flowering and fruit development; avoid waterlogging.' },
};


// Default farm-budget references are per kg of harvested crop, not a farmer-specific quote.
// Rice/potato/tomato benchmarks: DAM FY2023 production-cost series (reported by CPD).
// Onion benchmark: BARC onion value-chain study, survey-area average (2020).
// Yield assumptions use BARC FRG-2024 yield goals where available; onion uses the
// BARC study's reported all-area cost/yield relationship. These are dated reference
// assumptions and are always displayed as estimates, never as guaranteed outcomes.
const autoProfitProfiles = {
  rice: { yieldKgHa: 7500, costPerKg: 28.4, costSource: 'DAM FY2023 Boro-rice production-cost benchmark', yieldSource: 'BARC FRG-2024 Boro rice yield goal (7.5 t/ha)' },
  potato: { yieldKgHa: 30000, costPerKg: 10.5, costSource: 'DAM FY2023 production-cost benchmark', yieldSource: 'BARC FRG-2024 potato yield goal' },
  onion: { yieldKgHa: 20000, costPerKg: 14.95, costSource: 'BARC onion value-chain study (2020)', yieldSource: 'BARC FRG-2024 onion yield goal (20 t/ha)' },
  tomato: { yieldKgHa: 75000, costPerKg: 9.5, costSource: 'DAM FY2023 production-cost benchmark', yieldSource: 'BARC FRG-2024 winter tomato yield goal' },
};

const fertilizerSchedules = {
  rice: [
    { stage: 'Final land preparation / establishment', stageBn: 'শেষ জমি প্রস্তুতি / চারা প্রতিষ্ঠা', ureaShare: 1/3, otherShare: 1, potassiumShare: 1, organicShare: 1, note: 'Apply full TSP, MOP and gypsum basally; first urea split.', noteBn: 'শেষ জমি তৈরির সময় সব টিএসপি, এমওপি ও জিপসাম মাটিতে মেশান; ইউরিয়ার প্রথম ভাগ দিন।' },
    { stage: 'Active tillering', stageBn: 'কুশি গজানোর সক্রিয় পর্যায়', ureaShare: 1/3, otherShare: 0, potassiumShare: 0, organicShare: 0, note: 'Apply second urea split under moist soil condition.', noteBn: 'মাটি আর্দ্র থাকা অবস্থায় ইউরিয়ার দ্বিতীয় ভাগ প্রয়োগ করুন।' },
    { stage: '5–7 days before panicle initiation', stageBn: 'শীষ বের হওয়ার ৫–৭ দিন আগে', ureaShare: 1/3, otherShare: 0, potassiumShare: 0, organicShare: 0, note: 'Apply final urea split.', noteBn: 'ইউরিয়ার শেষ ভাগ প্রয়োগ করুন।' },
  ],
  potato: [
    { stage: 'Final land preparation / planting', stageBn: 'শেষ জমি প্রস্তুতি / রোপণ', ureaShare: 1/2, otherShare: 1, potassiumShare: 1/2, organicShare: 1, note: 'Apply all organic manure, TSP and gypsum; apply half urea and half potassium basally.', noteBn: 'সব জৈব সার, টিএসপি ও জিপসাম এবং ইউরিয়া ও পটাশের অর্ধেক শেষ জমি তৈরির সময় প্রয়োগ করুন।' },
    { stage: '30–35 days after planting (earthing-up)', stageBn: 'রোপণের ৩০–৩৫ দিন পর (গোড়ায় মাটি দেওয়া)', ureaShare: 1/2, otherShare: 0, potassiumShare: 1/2, organicShare: 0, note: 'Side-dress the remaining urea and potassium during earthing-up.', noteBn: 'গোড়ায় মাটি দেওয়ার সময় বাকি ইউরিয়া ও পটাশ উপরি প্রয়োগ করুন।' },
  ],
  onion: [
    { stage: 'Final land preparation / planting', stageBn: 'শেষ জমি প্রস্তুতি / চারা রোপণ', ureaShare: 1/2, otherShare: 1, potassiumShare: 1/2, organicShare: 1, note: 'Apply all organic manure, TSP, gypsum and half SOP; apply half urea basally.', noteBn: 'সব জৈব সার, টিএসপি, জিপসাম, এসওপির অর্ধেক এবং ইউরিয়ার অর্ধেক জমি তৈরির সময় প্রয়োগ করুন।' },
    { stage: '25 days after planting', stageBn: 'রোপণের ২৫ দিন পর', ureaShare: 1/4, otherShare: 0, potassiumShare: 1/4, organicShare: 0, note: 'Side-dress one quarter of total urea and SOP.', noteBn: 'মোট ইউরিয়া ও এসওপির এক-চতুর্থাংশ উপরি প্রয়োগ করুন।' },
    { stage: '50 days after planting', stageBn: 'রোপণের ৫০ দিন পর', ureaShare: 1/4, otherShare: 0, potassiumShare: 1/4, organicShare: 0, note: 'Side-dress the remaining one quarter of total urea and SOP for bulb production.', noteBn: 'কন্দ উৎপাদনের জন্য বাকি এক-চতুর্থাংশ ইউরিয়া ও এসওপি উপরি প্রয়োগ করুন।' },
  ],
  tomato: [
    { stage: 'Final land preparation', stageBn: 'শেষ জমি প্রস্তুতি', ureaShare: 0, otherShare: 1, potassiumShare: 0, organicShare: 1/2, note: 'Apply all TSP and gypsum, and half of organic manure. Do not apply the N/K top-dress portion yet.', noteBn: 'সব টিএসপি ও জিপসাম এবং জৈব সারের অর্ধেক জমি তৈরির সময় দিন। ইউরিয়া ও পটাশের উপরি প্রয়োগ এখন করবেন না।' },
    { stage: 'Before transplanting (planting pits)', stageBn: 'চারা রোপণের আগে (গর্তে)', ureaShare: 0, otherShare: 0, potassiumShare: 0, organicShare: 1/2, note: 'Place the remaining half of organic manure in the planting pits before seedlings are transplanted.', noteBn: 'চারা রোপণের আগে গর্তে বাকি অর্ধেক জৈব সার দিন।' },
    { stage: '15 days after transplanting', stageBn: 'চারা রোপণের ১৫ দিন পর', ureaShare: 1/2, otherShare: 0, potassiumShare: 1/2, organicShare: 0, note: 'Apply half of total urea and potassium as ring application under moist soil.', noteBn: 'মাটি আর্দ্র থাকা অবস্থায় গাছের চারপাশে বলয় পদ্ধতিতে ইউরিয়া ও পটাশের অর্ধেক প্রয়োগ করুন।' },
    { stage: '35 days after transplanting', stageBn: 'চারা রোপণের ৩৫ দিন পর', ureaShare: 1/2, otherShare: 0, potassiumShare: 1/2, organicShare: 0, note: 'Apply the remaining half of urea and potassium as ring application under moist soil.', noteBn: 'মাটি আর্দ্র থাকা অবস্থায় গাছের চারপাশে বাকি অর্ধেক ইউরিয়া ও পটাশ প্রয়োগ করুন।' },
  ],
};

const round = (n, digits = 2) => Number(n.toFixed(digits));

function calculateAutoProfit(input, market) {
  const profile = autoProfitProfiles[input.cropKey];
  if (!profile) throw new Error('No verified farm-budget reference is available for this crop yet.');
  const areaHa = Number(input.areaHa ?? 0.404685642); // simple default: one acre
  if (!Number.isFinite(areaHa) || areaHa <= 0 || areaHa > 10000) throw new Error('Enter a valid field area.');
  const quantityKg = profile.yieldKgHa * areaHa;
  const totalCost = quantityKg * profile.costPerKg;
  const currentPrice = Number(market?.currentPrice);
  const historicalAverage = Number(market?.average30Day);
  const hasMarket = Number.isFinite(currentPrice) && currentPrice > 0;
  const hasHistory = Number.isFinite(historicalAverage) && historicalAverage > 0;
  const sellNowRevenue = hasMarket ? quantityKg * currentPrice : null;
  const sellNowNet = hasMarket ? sellNowRevenue - totalCost : null;
  // Historical average is a reference scenario only, not a predicted future price.
  const referenceRevenue = hasHistory ? quantityKg * historicalAverage : null;
  const referenceNet = hasHistory ? referenceRevenue - totalCost : null;
  return {
    cropKey: input.cropKey, areaHa: round(areaHa), areaAcres: round(areaHa / 0.404685642),
    quantityKg: round(quantityKg), totalCost: round(totalCost), estimatedCostPerKg: profile.costPerKg,
    estimatedCostSource: profile.costSource, yieldSource: profile.yieldSource,
    breakEvenPrice: round(totalCost / quantityKg),
    market: market || null,
    sellNow: hasMarket ? { pricePerKg: round(currentPrice), revenue: round(sellNowRevenue), netProfit: round(sellNowNet) } : null,
    historicalReference: hasHistory ? { pricePerKg: round(historicalAverage), revenue: round(referenceRevenue), netProfit: round(referenceNet) } : null,
    comparisonAvailable: hasMarket && hasHistory,
    recommendation: !hasMarket ? 'NO_CURRENT_MARKET_DATA' : !hasHistory ? 'INSUFFICIENT_HISTORY' : historicalAverage > currentPrice ? 'HISTORICAL_AVERAGE_ABOVE_CURRENT' : 'CURRENT_AT_OR_ABOVE_AVERAGE',
    note: 'One-acre default farm-budget estimate. Production cost and yield are historical/reference assumptions; actual results vary by season, variety, soil, labour, input prices and farm practice. The 30-day average is historical data, not a forecast.',
  };
}


function calculateInputs(input) {
  const profile = cropProfiles[input.cropKey];
  const areaHa = Number(input.areaHa);
  const efficiency = Number(input.irrigationEfficiency ?? 0.7);
  const depthMm = Number(input.irrigationDepthMm ?? profile?.irrigationDepthMm);
  const events = Number(input.irrigationEvents ?? 1);
  if (!profile) throw new Error('Choose a supported crop.');
  if (!Number.isFinite(areaHa) || areaHa <= 0 || areaHa > 10000) throw new Error('Enter a valid cultivated area in hectares.');
  if (!Number.isFinite(efficiency) || efficiency <= 0.1 || efficiency > 1) throw new Error('Irrigation efficiency must be greater than 10% and at most 100%.');
  if (!Number.isFinite(depthMm) || depthMm <= 0 || depthMm > 200) throw new Error('Enter an irrigation depth between 1 and 200 mm.');
  if (!Number.isInteger(events) || events < 1 || events > 100) throw new Error('Enter 1 to 100 irrigation events.');
  const soilClass = input.soilClass || 'medium';
  const nutrientRate = profile.nutrientsBySoil[soilClass];
  if (!nutrientRate) throw new Error('Choose a soil fertility class.');
  const nutrient = Object.fromEntries(Object.entries(nutrientRate).map(([key, rate]) => [key, round(rate * areaHa)]));
  // BARC FRG-2024 lists urea 46% N, TSP 20% P and MOP 50% K. For onion, FRG says use potassium sulphate instead of MOP; SOP uses an approximate 41.5% K and 18% S product composition for this estimate.
  const potassiumProductKg = profile.potassiumProduct === 'SOP' ? nutrient.k / 0.415 : nutrient.k / 0.50;
  const sulphurFromPotassiumProduct = profile.potassiumProduct === 'SOP' ? potassiumProductKg * 0.18 : 0;
  const fertilizer = {
    ureaKg: round(nutrient.n / 0.46),
    tspKg: round(nutrient.p / 0.20),
    potassiumProduct: profile.potassiumProduct || 'MOP',
    potassiumProductKg: round(potassiumProductKg),
    gypsumKg: round(Math.max(0, nutrient.s - sulphurFromPotassiumProduct) / 0.16),
    organicManureTon: round(profile.organic_t_ha * areaHa),
  };
  const areaM2 = areaHa * 10000;
  const netWaterPerEventLitres = depthMm * areaM2;
  const grossWaterPerEventLitres = netWaterPerEventLitres / efficiency;
  return {
    cropKey: input.cropKey, cropLabel: profile.label, cropLabelBn: profile.labelBn, areaHa: round(areaHa), soilClass,
    nutrientKg: nutrient, fertilizer, irrigation: {
      depthMm, events, efficiency: round(efficiency * 100, 1),
      netLitresPerEvent: Math.round(netWaterPerEventLitres), grossLitresPerEvent: Math.round(grossWaterPerEventLitres),
      grossLitresForEnteredEvents: Math.round(grossWaterPerEventLitres * events),
      grossM3ForEnteredEvents: round((grossWaterPerEventLitres * events) / 1000),
    },
    waterNote: profile.waterNote,
    fertilizerSchedule: fertilizerSchedules[input.cropKey].map((stage) => ({ ...stage, ureaKg: round(fertilizer.ureaKg * stage.ureaShare), tspKg: round(fertilizer.tspKg * stage.otherShare), potassiumProductKg: round(fertilizer.potassiumProductKg * stage.potassiumShare), gypsumKg: round(fertilizer.gypsumKg * stage.otherShare), organicManureTon: round(fertilizer.organicManureTon * stage.organicShare) })),
    irrigationGuidance: ({ rice: ['After establishment: maintain shallow water as locally recommended.', 'Tillering to panicle initiation: use controlled irrigation; avoid unnecessary deep flooding.', 'Flowering: avoid moisture stress; drain as advised before harvest.'], potato: ['After planting: irrigate lightly if soil is dry.', 'Stolon/tuber initiation: maintain even soil moisture.', 'Tuber bulking: irrigate when the root zone begins to dry; avoid waterlogging.', 'Stop irrigation before harvest as locally recommended.'], onion: ['After transplanting: light irrigation for establishment.', 'Leaf growth and bulb initiation: maintain regular, light moisture.', 'Bulb enlargement: avoid moisture stress and standing water.', 'Reduce/stop irrigation before harvest as crop tops mature.'], tomato: ['After transplanting: irrigate to establish seedlings.', 'Vegetative growth: irrigate when root-zone soil begins to dry.', 'Flowering and fruit set: maintain steady moisture.', 'Fruit development: avoid alternate severe drying and overwatering.'] })[input.cropKey],
    source: 'BARC Fertilizer Recommendation Guide-2024 crop tables; midpoint of the selected soil-test class range. Rates are crop/variety/AEZ dependent and must be checked against the local guide recommendation.',
  };
}

module.exports = { cropProfiles, autoProfitProfiles, calculateAutoProfit, calculateInputs };
