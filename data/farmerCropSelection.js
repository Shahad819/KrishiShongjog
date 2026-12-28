// Transparent crop-opportunity scoring. This is a data-driven rules engine,
// not a trained ML model or a future-price prediction.
const round = value => Number(Number(value || 0).toFixed(2));

function scoreCropOpportunity({ crop, cropKey, demandPoolCount = 0, demandQuantityKg = 0, availableListingKg = 0, purchaseHistory = {}, plantingMonths = [], month = new Date().getMonth() + 1 }) {
  const inPlantingWindow = plantingMonths.includes(month);
  const seasonScore = inPlantingWindow ? 25 : 3;
  const demandScore = Math.min(15, Math.max(0, demandPoolCount) * 5);
  const demandSupplyRatio = availableListingKg > 0 ? demandQuantityKg / availableListingKg : (demandQuantityKg > 0 ? 2 : 0);
  const balanceScore = Math.min(10, demandSupplyRatio * 5);

  const historyQuantityKg = Math.max(0, Number(purchaseHistory.totalQuantityKg || 0));
  const historyBuyers = Math.max(0, Number(purchaseHistory.uniqueBuyers || 0));
  const historyTransactions = Math.max(0, Number(purchaseHistory.transactionCount || 0));

  // Buyer breadth is scored independently from transaction volume/frequency.
  const buyerCountScore = Math.min(25, historyBuyers * 5);
  const purchaseHistoryScore = Math.min(25,
    Math.min(15, Math.log10(historyQuantityKg + 1) * 4.5) +
    Math.min(10, historyTransactions * 2)
  );
  const totalScore = Math.min(100, Math.round(
    seasonScore + demandScore + balanceScore + buyerCountScore + purchaseHistoryScore
  ));

  const reasons = [];
  if (inPlantingWindow) reasons.push('Currently within the reference planting window.');
  else reasons.push('Outside the reference planting window; check the next suitable season.');
  if (demandPoolCount > 0) reasons.push(`${demandPoolCount} open/ready buyer demand pool(s) found in the marketplace.`);
  else reasons.push('No open buyer demand pool was found for this crop.');
  reasons.push(`Historical buyer count: ${historyBuyers} unique buyer(s).`);
  if (historyTransactions > 0) reasons.push(`Purchase history: ${round(historyQuantityKg)} kg across ${historyTransactions} recorded purchase(s).`);
  else reasons.push('No completed/confirmed project purchase history is recorded for this crop yet.');

  const reasonsBn = [
    inPlantingWindow ? 'বর্তমান রেফারেন্স রোপণ সময়ের মধ্যে রয়েছে।' : 'বর্তমান রেফারেন্স রোপণ সময়ের বাইরে; পরবর্তী উপযুক্ত মৌসুম যাচাই করুন।',
    demandPoolCount > 0 ? `মার্কেটপ্লেসে ${demandPoolCount}টি খোলা/প্রস্তুত ক্রেতা চাহিদা পুল পাওয়া গেছে।` : 'এই ফসলের জন্য কোনো খোলা ক্রেতা চাহিদা পুল পাওয়া যায়নি।',
    `ক্রেতার সংখ্যা: ${historyBuyers} জন স্বতন্ত্র ক্রেতা।`,
    historyTransactions > 0 ? `ক্রয় ইতিহাস: ${round(historyQuantityKg)} কেজি, ${historyTransactions}টি নিশ্চিত/সম্পন্ন ক্রয়।` : 'এই ফসলের কোনো নিশ্চিত প্রকল্প-ক্রয় ইতিহাস নেই।',
  ];

  return {
    cropId: String(crop._id), cropName: crop.name, cropNameBn: crop.bangla_name || crop.name,
    market: null, cropKey, score: totalScore, inPlantingWindow, plantingMonths,
    demand: { openPoolCount: demandPoolCount, requestedQuantityKg: round(demandQuantityKg), availableListingKg: round(availableListingKg) },
    buyerCount: historyBuyers,
    purchaseHistory: { totalQuantityKg: round(historyQuantityKg), uniqueBuyers: historyBuyers, transactionCount: historyTransactions, latestPurchaseAt: purchaseHistory.latestPurchaseAt || null },
    scoreBreakdown: { season: seasonScore, buyerDemand: demandScore, demandSupply: round(balanceScore), buyerCount: round(buyerCountScore), purchaseHistory: round(purchaseHistoryScore) },
    reasons, reasonsBn,
  };
}

function rankCropOpportunities(items) {
  return [...items].sort((a, b) => b.score - a.score || (b.buyerCount || 0) - (a.buyerCount || 0) || (b.demand?.openPoolCount || 0) - (a.demand?.openPoolCount || 0));
}

module.exports = { scoreCropOpportunity, rankCropOpportunities };
