import { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { Navigate } from 'react-router-dom';
import { CircleMarker, MapContainer, Polyline, Popup, TileLayer } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import './shared-deliveries.css';
import { useLanguage } from '../i18n';

function currentUser() { try { return JSON.parse(localStorage.getItem('shashyaSetuUser') || 'null'); } catch { return null; } }
function TrackingMap({ delivery }) {
  const positions = (delivery.route_geometry?.coordinates || []).map(([lng, lat]) => [lat, lng]);
  if (!positions.length) return <p className="sd-muted">Route map is unavailable for this delivery.</p>;
  return <MapContainer className="sd-map" bounds={positions} scrollWheelZoom><TileLayer attribution='&copy; OpenStreetMap contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"/><Polyline positions={positions} pathOptions={{ color: '#16834a', weight: 5 }}/><CircleMarker center={positions[0]} radius={8}><Popup>Origin: {delivery.origin_hub?.name}</Popup></CircleMarker><CircleMarker center={positions[positions.length - 1]} radius={8}><Popup>Destination: {delivery.destination_hub?.name}</Popup></CircleMarker></MapContainer>;
}
export default function BuyerDeliveryTracking() {
  const user = currentUser();
  const { t } = useLanguage();
  const [deliveries, setDeliveries] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const auth = useMemo(() => ({ headers: { Authorization: `Bearer ${user?.token || ''}` } }), [user?.token]);
  const load = useCallback(async (silent = false) => { if (!silent) setLoading(true); setError(''); try { const { data } = await axios.get('/api/v1/shared-deliveries/my-tracking', auth); setDeliveries(data.deliveries || []); } catch (e) { setError(e.response?.data?.message || 'Could not load your delivery tracking.'); } finally { if (!silent) setLoading(false); } }, [auth]);
  useEffect(() => {
    if (!user?.token) return;
    load();
    const timer = setInterval(() => load(true), 30000);
    const handleFocus = () => load(true);
    window.addEventListener('focus', handleFocus);
    return () => { clearInterval(timer); window.removeEventListener('focus', handleFocus); };
  }, [load, user?.token]);
  const payTransport = async (delivery) => {
    const method = window.prompt(t('Payment method: enter BKASH or NAGAD'), 'BKASH');
    if (!method) return;
    const wallet = window.prompt(t('Enter your 11-digit bKash/Nagad wallet number'));
    if (!wallet) return;
    try {
      const { data } = await axios.post(`/api/v1/shared-deliveries/${delivery.delivery_id}/pay-transport`,
        { method: method.toUpperCase(), wallet_number: wallet }, auth);
      window.alert(data.message || t('Delivery payment completed.'));
      load(true);
    } catch (e) {
      window.alert(e.response?.data?.message || t('Delivery payment failed.'));
      load(true);
    }
  };
  if (!user?.token || user.role !== 'BUYER') return <Navigate to="/login" replace/>;
  return <main className="sd-page"><header className="sd-header"><div><p className="sd-eyebrow">ORDER JOURNEY</p><h1>My delivery tracking</h1><a href="/receipts">Confirm handover or report a delivery problem →</a><p>See delivery status and estimated arrival after the administrator starts the truck.</p></div><button className="sd-secondary" onClick={load} disabled={loading}>Refresh</button></header>
    {error && <div className="sd-alert sd-error">{error}</div>}
    {loading ? <p>Loading your deliveries…</p> : deliveries.length === 0 ? <section className="sd-panel"><h2>No delivery has been assigned yet</h2><p className="sd-muted">Once your confirmed purchase is included in a shared truck plan, it will appear here.</p></section> : deliveries.map(d => <article className="sd-delivery" key={d._id}><div className="sd-delivery-head"><div><strong>{d.delivery_id}</strong><p>{d.origin_hub?.name} → {d.destination_hub?.name}</p></div><span>{d.status}</span></div><div className="sd-stats"><div><small>Distance</small><b>{d.distance_km} km</b></div><div><small>Estimated travel time</small><b>{d.estimated_duration_minutes ?? d.duration_minutes} min</b></div><div><small>Your quantity</small><b>{d.allocations.reduce((sum,a)=>sum+Number(a.quantity_kg||0),0)} kg</b></div><div><small>Remaining time</small><b>{d.status === 'IN_TRANSIT' ? `${d.remaining_minutes} min` : d.status === 'SCHEDULED' ? 'Scheduled' : 'Not started'}</b></div></div>
      {d.status === 'SCHEDULED' && <div className="sd-alert">Scheduled departure: {d.scheduled_start_at ? new Date(d.scheduled_start_at).toLocaleString() : '—'}<br/>Estimated arrival: {d.estimated_arrival_at ? new Date(d.estimated_arrival_at).toLocaleString() : '—'}</div>}
      {d.delivery_started_at && <div className="sd-alert sd-success">Started: {new Date(d.delivery_started_at).toLocaleString()}<br/>Estimated arrival: {new Date(d.estimated_arrival_at).toLocaleString()}</div>}
      {d.status === 'PLANNED' && <p className="sd-muted">Your delivery is planned. The administrator can start it now or schedule a future departure; the estimated arrival will then appear here.</p>}
      <TrackingMap delivery={d}/>
      <div className="sd-panel" style={{ marginTop: '1rem' }}>
        <div>
          <small className="sd-muted">Delivery cost charged</small>
          <h2 style={{ margin: '0.25rem 0 0' }}>
            ৳{d.allocations.reduce((sum, allocation) => sum + Number(allocation.allocated_cost_bdt || 0), 0).toLocaleString('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </h2>
          <p className="sd-muted" style={{ margin: '0.25rem 0' }}>
            Separate transport payment: {d.allocations.every(a => a.delivery_payment_status === 'PAID') ? 'PAID' : 'PAYMENT DUE'}
          </p>
          {d.allocations.some(a => a.delivery_payment_status !== 'PAID') && (
            <button className="sd-secondary" onClick={() => payTransport(d)}>Pay delivery charge separately</button>
          )}
          {d.allocations.map((a, i) => a.delivery_payment_status === 'PAID' ? (
            <small key={i} className="sd-muted">Paid via {a.delivery_payment_method || 'MFS'} · {a.delivery_payment_ref}</small>
          ) : null)}
        </div>
      </div>
    </article>)}
    <p className="sd-attribution">ETA is calculated from OSRM road distance and a configurable average truck speed, added to the scheduled or actual departure time. It is an estimate, not live GPS tracking or a traffic-adjusted guarantee. Map data © OpenStreetMap contributors.</p>
  </main>;
}
