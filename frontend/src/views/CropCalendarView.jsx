import { useEffect, useState } from 'react';
import axios from 'axios';
import { useLanguage } from '../i18n';
import './weather-crop-advisor.css';

const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const monthLabels = values => (values || []).map(month => MONTHS[month - 1]).join(', ') || '—';

export default function CropCalendarView() {
  const { t } = useLanguage();
  const [crops, setCrops] = useState([]);
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    axios.get('/api/v1/crop-calendar').then(({ data }) => setCrops(data.crops || []))
      .catch(err => setError(err.response?.data?.message || 'Could not load the Bangladesh crop calendar.'))
      .finally(() => setLoading(false));
  }, []);
  return <main className="weather-page">
    <header className="weather-header"><div><span className="weather-eyebrow">KRISHISHONGJOG · BANGLADESH AGRICULTURE</span><h1>{t('Bangladesh Crop Calendar')}</h1><p>{t('Explore typical planting, nursery, transplanting and harvesting windows for common crops in Bangladesh.')}</p></div><span className="calendar-static-label">{t('SEASONAL REFERENCE')}</span></header>
    <section className="weather-panel crop-calendar-panel"><div className="weather-section-title"><div><h2>{t('Seasonal crop guide')}</h2><p>{t('Choose a crop to see its broad seasonal cultivation windows and estimated growing duration.')}</p></div></div>
      <label className="calendar-filter">{t('Filter crop')}<select value={filter} onChange={e => setFilter(e.target.value)}><option value="all">{t('All crops')}</option>{crops.map(crop => <option key={crop.cropId} value={crop.cropId}>{crop.cropName}</option>)}</select></label>
      {loading && <p>{t('Loading crop calendar…')}</p>}{error && <p className="weather-error">{error}</p>}
      {crops.filter(crop => filter === 'all' || crop.cropId === filter).map(crop => <article className="calendar-crop-card" key={crop.cropId}><div className="calendar-crop-heading"><div><h3>{crop.cropName} <small>{crop.cropNameBn}</small></h3><p>{crop.durationMinDays}–{crop.durationMaxDays} {t('days')} · {t('planning estimate')} {crop.planningDurationDays} {t('days')}</p></div></div><p className="calendar-duration-note">{crop.durationNote}</p><div className="calendar-season-grid">{crop.seasons.map(season => <div className="calendar-season" key={season.name}><strong>{season.name}</strong><span><b>{t('Nursery')}:</b> {monthLabels(season.nurseryMonths)}</span><span><b>{t('Sowing / planting')}:</b> {monthLabels(season.plantingMonths)}</span><span><b>{t('Transplanting')}:</b> {monthLabels(season.transplantMonths)}</span><span><b>{t('Harvest')}:</b> {monthLabels(season.harvestMonths)}</span></div>)}</div><small className="calendar-source-note">{t('Reference')}: {crop.sourceNotes.join(' ')}</small></article>)}
      {!loading && crops.length === 0 && !error && <p>{t('No crop calendar entries are available.')}</p>}
      <p className="calendar-footnote">{t('These are broad Bangladesh planning windows, not guaranteed dates. Actual timing varies by district, variety, soil, water availability and local agricultural advice. This page does not provide live weather forecasts.')}</p>
    </section>
  </main>;
}
