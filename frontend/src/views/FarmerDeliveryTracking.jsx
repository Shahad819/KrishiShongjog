import { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { Navigate } from 'react-router-dom';
import { CircleMarker, MapContainer, Polyline, Popup, TileLayer } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import './shared-deliveries.css';

function currentUser() { try { return JSON.parse(localStorage.getItem('shashyaSetuUser') || 'null'); } catch { return null; } }
function TrackingMap({ delivery }) {
  const positions = (delivery.route_geometry?.coordinates || []).map(([lng, lat]) => [lat, lng]);
  if (!positions.length) return <p className="sd-muted">Route map is unavailable for this delivery.</p>;
  return <MapContainer className="sd-map" bounds={positions} scrollWheelZoom><TileLayer attribution='&copy; OpenStreetMap contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"/><Polyline positions={positions} pathOptions={{ color: '#16834a', weight: 5 }}/><CircleMarker center={positions[0]} radius={8}><Popup>Origin: {delivery.origin_hub?.name}</Popup></CircleMarker><CircleMarker center={positions[positions.length - 1]} radius={8}><Popup>Destination: {delivery.destination_hub?.name}</Popup></CircleMarker></MapContainer>;
}
export default function FarmerDeliveryTracking() {
  const user = currentUser();
  const [deliveries, setDeliveries] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const auth = useMemo(() => ({ headers: { Authorization: `Bearer ${user?.token || ''}` } }), [user?.token]);
  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const { data } = await axios.get('/api/v1/shared-deliveries/farmer-tracking', auth);
      setDeliveries(data.deliveries || []);
    } catch (e) {
      setError(e.response?.data?.message || 'Could not load your delivery tracking.');
    } finally { if (!silent) setLoading(false); }
  }, [auth]);
  useEffect(() => {
    if (!user?.token) return;
    load();
    const timer = setInterval(() => load(true), 30000);
    const handleFocus = () => load(true);
    window.addEventListener('focus', handleFocus);
    return () => { clearInterval(timer); window.removeEventListener('focus', handleFocus); };
  }, [load, user?.token]);
  if (!user?.token || user.role !== 'FARMER') return <Navigate to="/login" replace/>;
  return <main className="sd-page">
    <header className="sd-header"><div><p className="sd-eyebrow">FARMER HARVEST DELIVERY</p><h1>My delivery tracking</h1><p>Track deliveries that include your own crop listings and see the transport charge allocated to your harvest.</p></div><button className="sd-secondary" onClick={() => load()} disabled={loading}>Refresh</button></header>
    {error && <div className="sd-alert sd-error">{error}</div>}
    {loading ? <p>Loading your deliveries…</p> : deliveries.length === 0 ? <section className="sd-panel"><h2>No delivery has been assigned to your harvest yet</h2><p className="sd-muted">When a confirmed reservation or matched auction trade from one of your crop listings is added to a shared truck plan, it will appear here.</p></section> : deliveries.map(delivery => <article className="sd-delivery" key={delivery._id}>
      <div className="sd-delivery-head"><div><strong>{delivery.delivery_id}</strong><p>{delivery.origin_hub?.name} → {delivery.destination_hub?.name}</p></div><span>{delivery.status}</span></div>
      <div className="sd-stats"><div><small>Distance</small><b>{delivery.distance_km} km</b></div><div><small>Estimated travel time</small><b>{delivery.estimated_duration_minutes ?? delivery.duration_minutes} min</b></div><div><small>Your harvest quantity</small><b>{Number(delivery.farmer_total_quantity_kg || 0).toLocaleString()} kg</b></div></div>
      {delivery.status === 'SCHEDULED' && <div className="sd-alert">Scheduled departure: {delivery.scheduled_start_at ? new Date(delivery.scheduled_start_at).toLocaleString() : '—'}<br/>Estimated arrival: {delivery.estimated_arrival_at ? new Date(delivery.estimated_arrival_at).toLocaleString() : '—'}</div>}
      {delivery.delivery_started_at && <div className="sd-alert sd-success">Started: {new Date(delivery.delivery_started_at).toLocaleString()}<br/>Estimated arrival: {delivery.estimated_arrival_at ? new Date(delivery.estimated_arrival_at).toLocaleString() : '—'}</div>}
      {delivery.status === 'PLANNED' && <p className="sd-muted">Your harvest is included in a planned delivery. The administrator can schedule or start the truck.</p>}
      <div className="sd-table-wrap"><table className="sd-table"><thead><tr><th>Purchase</th><th>Your quantity</th><th>Delivery charge charged</th></tr></thead><tbody>{delivery.allocations.map((allocation, index) => <tr key={`${allocation.order_id}-${index}`}><td>{allocation.order_id}</td><td>{Number(allocation.farmer_quantity_kg || 0).toLocaleString()} kg</td><td>৳{Number(allocation.farmer_delivery_charge_bdt || 0).toLocaleString('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td></tr>)}</tbody></table></div>
      <TrackingMap delivery={delivery}/>
    </article>)}
    <p className="sd-attribution"> ETA is estimated from OSRM road distance and configured average truck speed; this is not live GPS tracking. Map data © OpenStreetMap contributors.</p>
  </main>;
}
