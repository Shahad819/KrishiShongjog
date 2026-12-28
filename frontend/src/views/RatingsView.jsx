import { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import './ratings.css';

function getUser() { try { return JSON.parse(localStorage.getItem('shashyaSetuUser') || 'null'); } catch { return null; } }
const auth = token => ({ headers: { Authorization: `Bearer ${token || ''}` } });
function Stars({ value }) { const full = Math.floor(Number(value || 0)); return <span className="rating-stars" aria-label={`${value} out of 5 stars`}>{'★'.repeat(full)}{'☆'.repeat(5 - full)} <b>{Number(value || 0).toFixed(2)}/5</b></span>; }
function RatingCard({ person }) {
  const f = person.rating?.factors || {};
  return <article className="rating-person-card">
    <div className="rating-person-head"><div><h3>{person.name}</h3><small>{person.user_id} · {person.district}</small></div><Stars value={person.rating?.stars} /></div>
    <div className="rating-meter"><span style={{ width: `${Math.max(0, Math.min(100, person.rating?.score || 0))}%` }} /></div>
    {person.role === 'BUYER' ? <div className="rating-factor-grid">
      <span>Payment completion <b>{f.paymentCompletion ?? 0}/30</b></span><span>Delivery & payment completion <b>{f.deliveryCompletion ?? 0}/20</b></span>
      <span>Matched auction quantity <b>{Number(f.matchedAuctionQuantityKg || 0).toLocaleString()} kg</b></span><span>Confirmed reservations <b>{f.confirmedReservations || 0}</b></span>
      <span>Refund orders <b className="rating-negative">{f.refundOrders || 0}</b></span><span>Verified reports <b className="rating-negative">{f.verifiedReports || 0}</b></span>
    </div> : <div className="rating-factor-grid">
      <span>Crop listings <b>{f.cropListings || 0}</b></span><span>Demand pools <b>{f.demandPools || 0}</b></span>
      <span>Purchased quantity <b>{Number(f.purchasedQuantityKg || 0).toLocaleString()} kg</b></span><span>Refund orders <b className="rating-negative">{f.refundOrders || 0}</b></span>
      <span>Verified reports <b className="rating-negative">{f.verifiedReports || 0}</b></span>
    </div>}
    <small className="rating-caption">Calculated from recorded marketplace activity. New or low-activity accounts start at a neutral provisional 3.00/5.</small>
  </article>;
}

export default function RatingsView() {
  const user = getUser();
  const [data, setData] = useState([]); const [ownProfile, setOwnProfile] = useState(null); const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [notice, setNotice] = useState('');
  const [draft, setDraft] = useState({ targetUserId: '', reportType: 'HUB_REPORT', description: '', orderId: '' });
  const [filter, setFilter] = useState('ALL');
  const headers = useMemo(() => auth(user?.token), [user?.token]);
  const load = async () => {
    setLoading(true); setError('');
    try {
      const [ratingResponse, reportResponse] = await Promise.all([
        axios.get('/api/v1/ratings', headers),
        user?.role === 'ADMIN' ? axios.get('/api/v1/ratings/reports', headers) : Promise.resolve({ data: { data: [] } }),
      ]);
      setData(ratingResponse.data.data || []); setOwnProfile(ratingResponse.data.ownProfile || null); setReports(reportResponse.data.data || []);
    } catch (err) { setError(err.response?.data?.message || 'Could not load ratings.'); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, [headers, user?.role]);
  const submitReport = async e => {
    e.preventDefault(); setError(''); setNotice('');
    try {
      await axios.post('/api/v1/ratings/reports', { ...draft, orderId: draft.orderId || null }, headers);
      setNotice('Verified report saved. The target rating will reflect the negative adjustment.');
      setDraft({ targetUserId: '', reportType: 'HUB_REPORT', description: '', orderId: '' }); await load();
    } catch (err) { setError(err.response?.data?.message || 'Could not save report.'); }
  };
  const title = user?.role === 'FARMER' ? 'My Farmer Rating & Buyer Ratings' : user?.role === 'BUYER' ? 'My Buyer Rating & Farmer Ratings' : 'Buyer & Farmer Ratings';
  const visible = data.filter(person => filter === 'ALL' || person.role === filter);
  return <main className="ratings-page">
    <header className="ratings-header"><div><span>KRISHISHONGJOG · TRUST & RELIABILITY</span><h1>Ratings & Reports</h1><p>Farmers see their own farmer rating and buyer ratings; buyers see their own buyer rating and farmer ratings. Admins can review both groups.</p></div><button onClick={load} disabled={loading}>Refresh</button></header>
    {error && <p className="rating-alert error">{error}</p>}{notice && <p className="rating-alert success">{notice}</p>}
    {ownProfile && <section className="rating-own-card"><div><small>YOUR CURRENT {ownProfile.role} RATING</small><h2>{ownProfile.name}</h2><p>Your score updates automatically as purchases, listings, reservations, payments and verified reports are recorded.</p></div><Stars value={ownProfile.rating?.stars} /></section>}
    {user?.role === 'ADMIN' && <section className="rating-admin-panel"><h2>Admin: Add a hub report / complaint</h2><p>Only administrators can record a verified report. Each verified report reduces the target account's score by 12 points.</p>
      <form onSubmit={submitReport} className="rating-report-form">
        <label>Reported account<select required value={draft.targetUserId} onChange={e => setDraft(x => ({ ...x, targetUserId: e.target.value }))}><option value="">Choose farmer or buyer</option>{data.map(p => <option key={p._id} value={p._id}>{p.name} — {p.role} ({p.user_id})</option>)}</select></label>
        <label>Report type<select value={draft.reportType} onChange={e => setDraft(x => ({ ...x, reportType: e.target.value }))}><option value="HUB_REPORT">Hub report</option><option value="ADMIN_COMPLAINT">Admin complaint</option></select></label>
        <label>Related order ID (optional)<input value={draft.orderId} onChange={e => setDraft(x => ({ ...x, orderId: e.target.value }))} placeholder="Order reference" /></label>
        <label className="rating-report-description">Complaint / report details<textarea required minLength={8} maxLength={1000} value={draft.description} onChange={e => setDraft(x => ({ ...x, description: e.target.value }))} placeholder="Describe the verified issue and supporting context..." /></label>
        <button type="submit">Save verified report</button>
      </form>
      <div className="rating-reports-list"><h3>Recorded reports</h3>{reports.length ? reports.map(report => <article key={report._id}><b>{report.target_user?.name || 'Unknown'} ({report.target_role})</b><span>{report.report_type} · {new Date(report.createdAt).toLocaleDateString()}</span><p>{report.description}</p></article>) : <p>No reports recorded yet.</p>}</div>
    </section>}
    <section className="rating-list-section"><div className="rating-list-heading"><h2>{title}</h2>{user?.role === 'ADMIN' && <select value={filter} onChange={e => setFilter(e.target.value)}><option value="ALL">All accounts</option><option value="BUYER">Buyers</option><option value="FARMER">Farmers</option></select>}</div>
      {loading ? <p>Loading ratings…</p> : visible.length ? <div className="rating-cards-grid">{visible.map(person => <RatingCard key={person._id} person={person} />)}</div> : <p>No accounts found.</p>}
    </section>
    <section className="rating-method"><h3>How scores are calculated</h3><div><p><b>Buyer activity weights:</b> payment completion 30, delivery & payment completion 20, matched auction quantity 25, confirmed reservations 25.</p><p><b>Farmer activity weights:</b> crop listings 20, demand-pool participation 20, purchased quantity 60. The weighted activity score lifts a neutral 3-star baseline toward 5 stars.</p><p><b>Negative factors:</b> each refunded order −8 points; each verified hub rejection/report or admin complaint −12 points. Final scores are capped between 0 and 5 stars. New accounts receive a neutral provisional 3-star score instead of an insufficient-history message.</p></div></section>
  </main>;
}
