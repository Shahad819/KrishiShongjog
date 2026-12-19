import { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { useLanguage } from '../i18n';
import './krishi-bondhu-planner.css';

function userToken() { try { return JSON.parse(localStorage.getItem('shashyaSetuUser') || 'null')?.token || ''; } catch { return ''; } }
const money = value => `৳${Number(value || 0).toLocaleString('en-BD', { maximumFractionDigits: 2 })}`;
const number = value => Number(value || 0).toLocaleString('en-BD', { maximumFractionDigits: 2 });

export default function KrishiBondhuPlanner() {
  const { language } = useLanguage();
  const bn = language === 'bn';
  const t = (en, bnText) => bn ? bnText : en;
  const auth = useMemo(() => ({ headers: { Authorization: `Bearer ${userToken()}` } }), []);
  const [crops, setCrops] = useState([]);
  const [cropId, setCropId] = useState('');
  const [grade] = useState('ALL');
  const [areaAcres, setAreaAcres] = useState('1');
  const [market, setMarket] = useState(null);
  const [profit, setProfit] = useState(null);
  const [inputs, setInputs] = useState(null);
  const [loading, setLoading] = useState(true);
  const [calculating, setCalculating] = useState(false);
  const [error, setError] = useState('');
  const [profitError, setProfitError] = useState('');
  const [inputError, setInputError] = useState('');
  const [opportunities, setOpportunities] = useState([]);
  const [opportunityMeta, setOpportunityMeta] = useState(null);
  const [opportunityLoading, setOpportunityLoading] = useState(true);
  const [opportunityError, setOpportunityError] = useState('');
  const crop = crops.find(item => item._id === cropId);



  useEffect(() => {
    axios.get('/api/v1/krishi-bondhu/planner/crops', auth)
      .then(({ data }) => { const list = data.data || []; setCrops(list); if (list.length) setCropId(list[0]._id); })
      .catch(err => setError(err.response?.data?.message || t('Could not load crop options.', 'ফসলের তালিকা লোড করা যায়নি।')))
      .finally(() => setLoading(false));
  }, [auth]);

  useEffect(() => {
    if (!cropId) return;
    let cancelled = false;
    setCalculating(true); setProfitError(''); setInputError(''); setProfit(null); setInputs(null); setMarket(null);
    const area = Number(areaAcres);
    if (!Number.isFinite(area) || area <= 0) { setCalculating(false); setProfitError(t('Enter a valid field area.', 'জমির সঠিক পরিমাণ দিন।')); return; }
    Promise.all([
      axios.get('/api/v1/krishi-bondhu/planner/market-history', { ...auth, params: { cropId, grade } }),
      axios.post('/api/v1/krishi-bondhu/planner/profit', { cropId, grade, areaHa: area * 0.404685642 }, auth),
      axios.post('/api/v1/krishi-bondhu/planner/inputs', { cropKey: crop?.plannerKey, areaAcres: area }, auth),
    ]).then(([marketResponse, profitResponse, inputResponse]) => {
      if (cancelled) return;
      setMarket(marketResponse.data); setProfit(profitResponse.data.data); setInputs(inputResponse.data.data);
    }).catch(err => {
      if (cancelled) return;
      const message = err.response?.data?.message || t('Could not calculate the crop plan.', 'ফসলের পরিকল্পনা হিসাব করা যায়নি।');
      setProfitError(message); setInputError(message);
    }).finally(() => { if (!cancelled) setCalculating(false); });
    return () => { cancelled = true; };
  }, [cropId, grade, areaAcres, auth, crop?.plannerKey]);

  useEffect(() => {
    let cancelled = false;
    setOpportunityLoading(true); setOpportunityError('');
    axios.get('/api/v1/krishi-bondhu/planner/crop-opportunities', auth)
      .then(({ data }) => { if (!cancelled) { setOpportunities(data.recommendations || []); setOpportunityMeta(data); } })
      .catch(err => { if (!cancelled) setOpportunityError(err.response?.data?.message || t('Could not load crop opportunities.', 'ফসলের সুযোগের তথ্য পাওয়া যায়নি।')); })
      .finally(() => { if (!cancelled) setOpportunityLoading(false); });
    return () => { cancelled = true; };
  }, [auth]);

  if (loading) return <section className="kb-tool-card">{t('Loading crop tools…', 'কৃষি হিসাবের তথ্য লোড হচ্ছে…')}</section>;
  if (error && !crops.length) return <section className="kb-tool-card kb-tool-error">{error}</section>;

  return <>
    <section className="kb-tool-card kb-opportunity-card">
      <div className="kb-tool-heading"><span className="kb-tool-icon">🌾</span><div><span className="kb-tool-kicker">{t('MARKET + SEASON OPPORTUNITY FINDER', 'বাজার ও মৌসুমভিত্তিক ফসল নির্বাচন')}</span><h2>{t('What should I grow next?', 'এরপর কোন ফসল চাষ করব?')}</h2><p>{t('Ranks crops using planting windows, open buyer demand, available listings, the number of distinct buyers and actual project purchase history.', 'রোপণের সময়, ক্রেতার খোলা চাহিদা, তালিকাভুক্ত সরবরাহ, স্বতন্ত্র ক্রেতার সংখ্যা ও প্রকল্পের প্রকৃত ক্রয় ইতিহাস দেখে সম্ভাব্য ফসল সাজায়।')}</p></div></div>
      {opportunityLoading && <p className="kb-tool-note">{t('Checking crop seasons and marketplace data…', 'ফসলের মৌসুম ও বাজারের তথ্য যাচাই হচ্ছে…')}</p>}
      {opportunityError && <p className="kb-tool-error">{opportunityError}</p>}
      {!opportunityLoading && opportunities.length > 0 && <>
        <p className="kb-tool-note">{t('Current reference month:', 'বর্তমান রেফারেন্স মাস:')} <strong>{opportunityMeta?.monthName}</strong></p>
        <div className="kb-opportunity-list">{opportunities.map((item, index) => <article className="kb-opportunity-item" key={item.cropId}>
          <div className="kb-opportunity-rank"><strong>#{index + 1}</strong><small>{item.score}/100</small></div>
          <div className="kb-opportunity-content"><div className="kb-opportunity-title"><h3>{bn ? item.cropNameBn : item.cropName}</h3>{index === 0 && <span>{t('Top match', 'সেরা মিল')}</span>}</div>
            <div className="kb-opportunity-metrics"><span>{t('Planting window:', 'রোপণের সময়:')} <strong>{item.inPlantingWindow ? t('Suitable now', 'এখন উপযুক্ত সময়') : t('Not in current window', 'বর্তমান সময় নয়')}</strong></span><span>{t('Open buyer pools:', 'খোলা ক্রেতা পুল:')} <strong>{item.demand.openPoolCount}</strong></span><span>{t('Open demand:', 'খোলা চাহিদা:')} <strong>{number(item.demand.requestedQuantityKg)} kg</strong></span><span>{t('Number of buyers:', 'ক্রেতার সংখ্যা:')} <strong>{number(item.buyerCount ?? item.purchaseHistory.uniqueBuyers)}</strong></span><span>{t('Purchase history:', 'ক্রয় ইতিহাস:')} <strong>{number(item.purchaseHistory.totalQuantityKg)} kg</strong> ({item.purchaseHistory.transactionCount} {t('purchases', 'টি ক্রয়')})</span><span>{t('Available listings:', 'উপলব্ধ তালিকা:')} <strong>{number(item.demand.availableListingKg)} kg</strong></span></div>
            <ul>{(bn ? item.reasonsBn : item.reasons).map((reason, reasonIndex) => <li key={reasonIndex}>{reason}</li>)}</ul>
          </div>
        </article>)}</div>
      </>}
      {!opportunityLoading && !opportunityError && !opportunities.length && <p className="kb-tool-note">{t('Not enough crop or marketplace data to rank opportunities yet.', 'ফসল বা বাজারের তথ্য কম থাকায় এখনই তালিকা করা যাচ্ছে না।')}</p>}
      <p className="kb-tool-source">{t('How the score works:', 'স্কোরের ভিত্তি:')} {t('planting season (25 points), open buyer demand (15), demand versus available listings (10), number of distinct historical buyers (25), and purchase history by quantity and transaction count (25). Buyer count and purchase history are separate factors. Latest benchmark is not part of this recommendation. Missing data receives no points; it is not guessed.', 'রোপণের মৌসুম (২৫), খোলা ক্রেতা চাহিদা (১৫), চাহিদা ও তালিকাভুক্ত সরবরাহের তুলনা (১০), স্বতন্ত্র ঐতিহাসিক ক্রেতার সংখ্যা (২৫), এবং পরিমাণ ও লেনদেনসংখ্যাভিত্তিক ক্রয় ইতিহাস (২৫)। ক্রেতার সংখ্যা ও ক্রয় ইতিহাস আলাদা বিষয় হিসেবে গণনা করা হয়। এই সুপারিশে সর্বশেষ বাজারদর ব্যবহার করা হয় না। তথ্য না থাকলে অনুমান করে স্কোর দেওয়া হয় না।')} {opportunityMeta?.limitations}</p>
    </section>

    <div className="kb-planner-grid">
    <section className="kb-tool-card kb-profit-tool">
      <div className="kb-tool-heading"><span className="kb-tool-icon">৳</span><div><span className="kb-tool-kicker">{t('AUTOMATIC FARM BUSINESS ESTIMATE', 'স্বয়ংক্রিয় খামার ব্যবসার হিসাব')}</span><h2>{t('Crop Profit Estimator', 'ফসলের লাভের হিসাব')}</h2><p>{t('Choose your crop. Field size defaults to one acre and can be adjusted; KrishiBondhu fills in reference yield, production cost and available market data automatically.', 'শুধু ফসল নির্বাচন করুন। জমির পরিমাণ ডিফল্ট এক একর, চাইলে পরিবর্তন করতে পারবেন। কৃষিবন্ধু সম্ভাব্য ফলন, উৎপাদন খরচ ও পাওয়া বাজারদর নিজে হিসাব করবে।')}</p></div></div>
      <div className="kb-tool-form-grid">
        <label>{t('Crop', 'ফসল')}<select value={cropId} onChange={e => setCropId(e.target.value)}>{crops.map(item => <option key={item._id} value={item._id}>{bn ? item.bangla_name || item.name : item.name}</option>)}</select></label>
        <label>{t('Field size (acres)', 'জমির পরিমাণ (একর)')}<input type="number" min="0.01" step="0.01" value={areaAcres} onChange={e => setAreaAcres(e.target.value)} /></label>
      </div>
      {calculating && <p className="kb-tool-note">{t('Updating estimates…', 'হিসাব হালনাগাদ হচ্ছে…')}</p>}
      {profitError && <p className="kb-tool-error">{profitError}</p>}
      {profit && <>
        <div className="kb-market-snapshot">
          <div><small>{t('Estimated harvest', 'সম্ভাব্য ফলন')}</small><strong>{number(profit.quantityKg)} kg</strong></div>
          <div><small>{t('Estimated cultivation cost', 'আনুমানিক উৎপাদন খরচ')}</small><strong>{money(profit.totalCost)}</strong></div>
          <div><small>{t('Break-even price', 'সমতা মূল্য')}</small><strong>{money(profit.breakEvenPrice)} / kg</strong></div>
        </div>
        <div className="kb-result-columns">
          <article><h3>{t('Revenue at latest benchmark', 'সর্বশেষ বাজারদরে সম্ভাব্য বিক্রয়')}</h3>{profit.sellNow ? <><p>{t('Benchmark price', 'বাজারদর')}</p><strong>{money(profit.sellNow.pricePerKg)} / kg</strong><p>{t('Estimated revenue', 'আনুমানিক বিক্রয়')}</p><strong>{money(profit.sellNow.revenue)}</strong><p>{t('Estimated net profit / loss', 'আনুমানিক নিট লাভ / ক্ষতি')}</p><strong className={profit.sellNow.netProfit >= 0 ? 'positive' : 'negative'}>{money(profit.sellNow.netProfit)}</strong></> : <p>{t('No current published benchmark is available for this crop and grade.', 'এই ফসল ও গ্রেডের জন্য বর্তমান প্রকাশিত বাজারদর নেই।')}</p>}</article>
          <article><h3>{t('Compare with 30-day market average', '৩০ দিনের গড় বাজারদরের সাথে তুলনা')}</h3>{profit.historicalReference ? <><p>{t('Historical average (not a future forecast)', 'গত ৩০ দিনের গড় (ভবিষ্যৎ পূর্বাভাস নয়)')}</p><strong>{money(profit.historicalReference.pricePerKg)} / kg</strong><p>{t('Reference revenue', 'তুলনামূলক বিক্রয়')}</p><strong>{money(profit.historicalReference.revenue)}</strong><p>{t('Reference net profit / loss', 'তুলনামূলক নিট লাভ / ক্ষতি')}</p><strong className={profit.historicalReference.netProfit >= 0 ? 'positive' : 'negative'}>{money(profit.historicalReference.netProfit)}</strong></> : <p>{t('Not enough published market history to make this comparison.', 'তুলনা করার মতো পর্যাপ্ত প্রকাশিত বাজার তথ্য নেই।')}</p>}</article>
        </div>
        {profit.recommendation === 'HISTORICAL_AVERAGE_ABOVE_CURRENT' && <p className="kb-tool-recommendation">{t('The 30-day historical average is above the latest benchmark. This describes past recorded prices only and does not predict a future increase.', 'গত ৩০ দিনের গড় দর সর্বশেষ দরের চেয়ে বেশি। এটি শুধু অতীতের রেকর্ডকৃত দরের তথ্য; ভবিষ্যতে দাম বাড়বে এমন পূর্বাভাস নয়।')}</p>}
        {profit.recommendation === 'CURRENT_AT_OR_ABOVE_AVERAGE' && <p className="kb-tool-recommendation">{t('The latest benchmark is at or above the 30-day historical average. This is a comparison of recorded prices, not a prediction of future prices.', 'সর্বশেষ দর গত ৩০ দিনের গড়ের সমান বা বেশি। এটি শুধু অতীতের রেকর্ডকৃত দরের তুলনা, ভবিষ্যৎ দরের পূর্বাভাস নয়।')}</p>}
        <p className="kb-tool-note">{profit.note} {t('Reference sources:', 'তথ্যসূত্র:')} {profit.estimatedCostSource}; {profit.yieldSource}. {t('The market snapshot uses published records in your project database.', 'বাজারদর আপনার প্রকল্পের ডেটাবেসে থাকা প্রকাশিত রেকর্ড থেকে নেওয়া হয়েছে।')}</p>
      </>}
      {market?.note && <p className="kb-tool-note">{market.note}</p>}
    </section>

    <section className="kb-tool-card kb-input-tool">
      <div className="kb-tool-heading"><span className="kb-tool-icon">🌱</span><div><span className="kb-tool-kicker">{t('CROP-SPECIFIC FARM INPUT PLAN', 'ফসলভিত্তিক কৃষি উপকরণ পরিকল্পনা')}</span><h2>{t('Smart Fertilizer & Irrigation Calculator', 'স্মার্ট সার ও সেচ হিসাব')}</h2><p>{t('Select the crop and field size above. Recommended fertilizer quantities and application stages are generated automatically.', 'উপরে ফসল ও জমির পরিমাণ নির্বাচন করুন। সারের পরিমাণ ও প্রয়োগের পর্যায় স্বয়ংক্রিয়ভাবে দেখানো হবে।')}</p></div></div>
      {inputError && <p className="kb-tool-error">{inputError}</p>}
      {inputs && <div className="kb-input-results">
        <h3>{t('Estimated fertilizer requirement for your field', 'আপনার জমির জন্য আনুমানিক সারের পরিমাণ')}</h3>
        <div className="kb-fertilizer-grid">{[[t('Urea', 'ইউরিয়া'),inputs.fertilizer.ureaKg,'kg'],[t('TSP', 'টিএসপি'),inputs.fertilizer.tspKg,'kg'],[inputs.fertilizer.potassiumProduct,inputs.fertilizer.potassiumProductKg,'kg'],[t('Gypsum', 'জিপসাম'),inputs.fertilizer.gypsumKg,'kg'],[t('Organic manure', 'জৈব সার'),inputs.fertilizer.organicManureTon,'t']].map(([label,value,unit]) => <div key={label}><small>{label}</small><strong>{number(value)} {unit}</strong></div>)}</div>
        <h3>{t('When and how much fertilizer to apply', 'কখন এবং কতটুকু সার প্রয়োগ করবেন')}</h3>
        <div className="kb-fertilizer-schedule">{inputs.fertilizerSchedule.map((stage,index) => <article key={`${stage.stage}-${index}`}><h4>{index+1}. {bn ? stage.stageBn : stage.stage}</h4><p>{bn ? stage.noteBn : stage.note}</p><div className="kb-fertilizer-grid"><div><small>{t('Urea', 'ইউরিয়া')}</small><strong>{number(stage.ureaKg)} kg</strong></div>{stage.tspKg > 0 && <div><small>TSP</small><strong>{number(stage.tspKg)} kg</strong></div>}{stage.potassiumProductKg > 0 && <div><small>{inputs.fertilizer.potassiumProduct}</small><strong>{number(stage.potassiumProductKg)} kg</strong></div>}{stage.gypsumKg > 0 && <div><small>{t('Gypsum', 'জিপসাম')}</small><strong>{number(stage.gypsumKg)} kg</strong></div>}{stage.organicManureTon > 0 && <div><small>{t('Organic manure', 'জৈব সার')}</small><strong>{number(stage.organicManureTon)} t</strong></div>}</div></article>)}</div>
        <h3>{t('Irrigation guidance', 'সেচের পরামর্শ')}</h3>
        <div className="kb-water-summary"><div><small>{t(`Estimated water per ${inputs.irrigation.depthMm} mm irrigation`, `প্রতি ${inputs.irrigation.depthMm} মিমি সেচে আনুমানিক পানি`)}</small><strong>{number(inputs.irrigation.grossLitresPerEvent)} L</strong></div><div><small>{t('Equivalent', 'সমপরিমাণ')}</small><strong>{number(inputs.irrigation.grossM3ForEnteredEvents)} m³</strong></div></div>
        <ul>{inputs.irrigationGuidance.map(item => <li key={item}>{item}</li>)}</ul>
        <p className="kb-tool-note">{inputs.waterNote} {t('Water volume is a planning estimate based on the crop profile and assumed irrigation efficiency, not a live soil-moisture measurement. Actual irrigation timing depends on soil, crop stage and local field conditions.', 'পানির পরিমাণ ফসলভিত্তিক অনুমান; মাটির আর্দ্রতার সরাসরি পরিমাপ নয়। প্রকৃত সেচের সময় মাটি, ফসলের পর্যায় ও স্থানীয় জমির অবস্থার ওপর নির্ভর করে।')}</p>
        <p className="kb-tool-source">{t('Reference: Bangladesh Agricultural Research Council (BARC), Fertilizer Recommendation Guide 2024. The guide advises location- and soil-test-specific recommendations; this screen uses a medium-soil reference and crop-stage splits as a farmer-friendly starting guide. Ask a local DAE/SRDI officer to confirm where soil-test or variety-specific advice is available.', 'তথ্যসূত্র: বাংলাদেশ কৃষি গবেষণা কাউন্সিল (বার্ক), সার সুপারিশমালা ২০২৪। এটি মাঝারি উর্বরতার মাটির একটি প্রাথমিক নির্দেশনা; মাটি পরীক্ষা ও জাতভিত্তিক পরামর্শের জন্য স্থানীয় কৃষি অফিস/এসআরডিআই-এর সাথে নিশ্চিত করুন।')} <a href="https://apps.barc.gov.bd/fertilizer_recommendation/FRG%20English%2030.10.2024.pdf" target="_blank" rel="noreferrer">{t('Open official BARC guide', 'বার্কের সরকারি নির্দেশিকা খুলুন')}</a></p>
      </div>}
    </section>
    </div>
  </>;
}
