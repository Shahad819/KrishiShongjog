import { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { CircleMarker, MapContainer, Polyline, Popup, TileLayer, useMap } from 'react-leaflet';
import { Navigate } from 'react-router-dom';
import 'leaflet/dist/leaflet.css';
import './shared-deliveries.css';

const API = '/api/v1/shared-deliveries';

// Stable route colors: purchases with identical origin + destination IDs always share a color.
const ROUTE_COLORS = [
  { bg: '#eff6ff', border: '#3b82f6', text: '#1e40af' },
  { bg: '#f0fdf4', border: '#22a06b', text: '#166534' },
  { bg: '#fff7ed', border: '#f97316', text: '#9a3412' },
  { bg: '#faf5ff', border: '#a855f7', text: '#6b21a8' },
  { bg: '#fdf2f8', border: '#ec4899', text: '#9d174d' },
  { bg: '#ecfeff', border: '#0891b2', text: '#155e75' },
  { bg: '#fefce8', border: '#ca8a04', text: '#854d0e' },
  { bg: '#f1f5f9', border: '#64748b', text: '#334155' },
];

const readUser = () => {
  try { return JSON.parse(localStorage.getItem('shashyaSetuUser') || 'null'); }
  catch { return null; }
};

function FitRoute({ positions }) {
  const map = useMap();
  useEffect(() => {
    if (positions.length > 1) map.fitBounds(positions, { padding: [35, 35] });
  }, [map, positions]);
  return null;
}

function RouteMap({ delivery }) {
  const positions = (delivery.route_geometry?.coordinates || []).map(([lng, lat]) => [lat, lng]);
  if (!positions.length) return <div className="sd-map-empty">Route geometry is unavailable.</div>;
  const start = positions[0];
  const end = positions[positions.length - 1];
  return (
    <MapContainer className="sd-map" center={start} zoom={7} scrollWheelZoom>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <Polyline positions={positions} pathOptions={{ color: '#16834a', weight: 5 }} />
      <CircleMarker center={start} radius={8} pathOptions={{ color: '#14532d', fillOpacity: 1 }}>
        <Popup>Origin: {delivery.origin_hub?.name}</Popup>
      </CircleMarker>
      <CircleMarker center={end} radius={8} pathOptions={{ color: '#b45309', fillOpacity: 1 }}>
        <Popup>Destination: {delivery.destination_hub?.name}</Popup>
      </CircleMarker>
      <FitRoute positions={positions} />
    </MapContainer>
  );
}

export default function SharedDeliveries() {
  const user = readUser();
  const [data, setData] = useState({ orders: [], hubs: [], deliveries: [], defaults: {} });
  const [selected, setSelected] = useState([]);
  const [originHubId, setOriginHubId] = useState('');
  const [capacity, setCapacity] = useState('10000');
  const [baseCost, setBaseCost] = useState('500');
  const [rate, setRate] = useState('25');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [startTimes, setStartTimes] = useState({});
  const auth = useMemo(() => ({ headers: { Authorization: `Bearer ${user?.token}` } }), [user?.token]);

  // Group every eligible purchase by its exact source-hub + destination-hub pair.
  // Auction orders without a preferred origin use the origin selected in truck settings.
  const routeGroups = useMemo(() => {
    const groups = new Map();
    for (const order of data.orders || []) {
      const originId = order.delivery_origin?._id || (order.source_type === 'BUYER_ORDER' ? originHubId : '');
      const destinationId = order.delivery_destination?._id || order.hub?._id || '';
      const key = `${originId || 'NO_ORIGIN'}::${destinationId || 'NO_DESTINATION'}`;
      if (!groups.has(key)) {
        const selectedOrigin = data.hubs.find((hub) => String(hub._id) === String(originId));
        groups.set(key, {
          key,
          origin: order.delivery_origin || selectedOrigin || null,
          destination: order.delivery_destination || order.hub || null,
          orders: [],
        });
      }
      groups.get(key).orders.push(order);
    }
    return [...groups.values()]
      .sort((a, b) => `${a.origin?.name || ''}-${a.destination?.name || ''}`.localeCompare(`${b.origin?.name || ''}-${b.destination?.name || ''}`))
      .map((group, index) => ({
        ...group,
        color: ROUTE_COLORS[index % ROUTE_COLORS.length],
        totalKg: group.orders.reduce((sum, order) => sum + Number(order.available_kg || 0), 0),
        selectableIds: group.orders.filter((order) => !order.already_planned).map((order) => order.source_id),
      }));
  }, [data.orders, data.hubs, originHubId]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data: result } = await axios.get(`${API}/planning-data`, auth);
      setData(result);
      setCapacity(String(result.defaults?.truck_capacity_kg ?? 10000));
      setBaseCost(String(result.defaults?.base_cost_bdt ?? 500));
      setRate(String(result.defaults?.per_km_rate_bdt ?? 25));
      setOriginHubId((current) => current || result.hubs?.[0]?._id || '');
    } catch (err) { setError(err.response?.data?.message || 'Could not load delivery planning data.'); }
    finally { setLoading(false); }
  }, [auth]);

  useEffect(() => { if (user?.token) load(); }, [load, user?.token]);

  const toggleOrder = (id) => setSelected((current) => current.includes(id) ? current.filter((x) => x !== id) : [...current, id]);
  const toggleRouteGroup = (group) => setSelected((current) => {
    const allSelected = group.selectableIds.length > 0 && group.selectableIds.every((id) => current.includes(id));
    return allSelected
      ? current.filter((id) => !group.selectableIds.includes(id))
      : [...new Set([...current, ...group.selectableIds])];
  });

  const startDelivery = async (delivery) => {
    const raw = startTimes[delivery.delivery_id];
    if (!raw) { setError('Choose the admin delivery start date and time first.'); return; }
    setError(''); setMessage('');
    try {
      const { data: result } = await axios.patch(`${API}/${encodeURIComponent(delivery.delivery_id)}/start`, { start_time: new Date(raw).toISOString() }, auth);
      setMessage(`${result.message} ETA: ${new Date(result.delivery.estimated_arrival_at).toLocaleString()} (distance-based estimate)`);
      await load();
    } catch (err) { setError(err.response?.data?.message || 'Could not start delivery.'); }
  };

  const createPlan = async () => {
    setError(''); setMessage(''); setSubmitting(true);
    try {
      const { data: result } = await axios.post(`${API}/plan`, {
        source_ids: selected,
        origin_hub_id: originHubId,
        truck_capacity_kg: Number(capacity),
        base_cost_bdt: Number(baseCost),
        per_km_rate_bdt: Number(rate),
      }, auth);
      setMessage(result.message);
      setSelected([]);
      await load();
    } catch (err) { setError(err.response?.data?.message || 'Could not create shared delivery.'); }
    finally { setSubmitting(false); }
  };

  if (!user?.token) return <Navigate to="/login" replace />;
  if (!['ADMIN', 'HUB_MANAGER'].includes(user.role)) return <Navigate to="/login" replace />;

  return (
    <div className="sd-page">
      <header className="sd-header">
        <div><p className="sd-eyebrow">OSRM + OPENSTREETMAP</p><h1>Shared Truck Deliveries</h1><p>Plan road routes, combine compatible buyer orders and allocate transport costs.</p></div>
        <button className="sd-secondary" onClick={load} disabled={loading}>Refresh</button>
      </header>
      {error && <div className="sd-alert sd-error">{error}</div>}
      {message && <div className="sd-alert sd-success">{message}</div>}

      <section className="sd-panel">
        <div className="sd-section-heading">
          <div><h2>1. Select purchases by route</h2><p className="sd-muted">Purchases with the same source hub and destination hub share one color. Select a whole route or individual purchases.</p></div>
          <span className="sd-selection-count">{selected.length} selected</span>
        </div>
        {loading ? <p>Loading orders...</p> : routeGroups.length === 0 ? <p>No cart purchases, matched auction purchases or confirmed reservations are eligible for delivery planning.</p> : (
          <div className="sd-route-groups">
            {routeGroups.map((group) => {
              const allSelected = group.selectableIds.length > 0 && group.selectableIds.every((id) => selected.includes(id));
              const someSelected = group.selectableIds.some((id) => selected.includes(id));
              return (
                <article className="sd-route-group" key={group.key} style={{ '--route-bg': group.color.bg, '--route-border': group.color.border, '--route-text': group.color.text }}>
                  <div className="sd-route-group-head">
                    <div className="sd-route-title">
                      <span className="sd-route-dot" />
                      <div><strong>{group.origin?.name || 'Origin not selected'} → {group.destination?.name || 'Destination unavailable'}</strong><small>{group.origin?.district || '—'} → {group.destination?.district || '—'}</small></div>
                    </div>
                    <div className="sd-route-summary"><strong>{group.orders.length} purchases</strong><span>{group.totalKg.toLocaleString()} kg total</span></div>
                  </div>
                  <div className="sd-route-select-all">
                    <label><input type="checkbox" checked={allSelected} ref={(node) => { if (node) node.indeterminate = someSelected && !allSelected; }} disabled={group.selectableIds.length === 0} onChange={() => toggleRouteGroup(group)} /> Select all purchases on this route</label>
                    <span>{group.selectableIds.length} available to plan</span>
                  </div>
                  <div className="sd-table-wrap"><table className="sd-table sd-route-table"><thead><tr><th>Select</th><th>Purchase source</th><th>Buyer</th><th>Crop / Grade</th><th>Delivery window</th><th>Quantity</th><th>Status</th></tr></thead>
                    <tbody>{group.orders.map((order) => <tr key={order.source_id}>
                      <td><input type="checkbox" checked={selected.includes(order.source_id)} disabled={order.already_planned} onChange={() => toggleOrder(order.source_id)} aria-label={`Select ${order.source_ref}`} /></td>
                      <td>{order.source_ref} <small>({order.source_type === 'RETAIL_ORDER' ? 'Cart purchase' : order.source_type === 'BUYER_ORDER' ? 'Double auction / retail order' : 'Demand pool reservation'})</small></td>
                      <td>{order.buyer?.name || 'Buyer'}</td><td>{order.crop?.name} / {order.grade}</td>
                      <td>{order.delivery_window}</td><td>{Number(order.available_kg).toLocaleString()} kg</td><td>{order.status}</td>
                    </tr>)}</tbody></table></div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="sd-panel">
        <h2>2. Truck and transport settings</h2>
        <div className="sd-settings">
          <label>Auction origin hub (reservations use their listing collection hub)<select value={originHubId} onChange={(e) => setOriginHubId(e.target.value)}><option value="">Choose origin</option>{data.hubs.map((hub) => <option key={hub._id} value={hub._id}>{hub.name} — {hub.district}</option>)}</select></label>
          <label>Truck capacity (kg)<input type="number" min="1" value={capacity} onChange={(e) => setCapacity(e.target.value)} /></label>
          <label>Base cost (৳)<input type="number" min="0" step="0.01" value={baseCost} onChange={(e) => setBaseCost(e.target.value)} /></label>
          <label>Cost per km (৳)<input type="number" min="0" step="0.01" value={rate} onChange={(e) => setRate(e.target.value)} /></label>
        </div>
        <p className="sd-muted">Estimated cost = base cost + (OSRM road distance × cost per km). If selected orders exceed truck capacity, they are split into multiple trucks.</p>
        <button className="sd-primary" disabled={submitting || loading || selected.length === 0 || !originHubId} onClick={createPlan}>{submitting ? 'Calculating route & planning...' : `Create shared delivery (${selected.length} selected)`}</button>
      </section>



      <section className="sd-panel"><h2>Existing planned deliveries</h2>
        {data.deliveries.length === 0 ? <p className="sd-muted">No active shared deliveries yet.</p> : data.deliveries.map((delivery) => <DeliveryCard key={delivery._id} delivery={delivery} startTime={startTimes[delivery.delivery_id] || ''} onStartChange={(value) => setStartTimes(current => ({ ...current, [delivery.delivery_id]: value }))} onStart={() => startDelivery(delivery)} />)}
      </section>
      <p className="sd-attribution">Routing: OSRM public demo service. Map data &copy; OpenStreetMap contributors. Public demo service is rate-limited and intended for development/testing.</p>
    </div>
  );
}

function DeliveryCard({ delivery, startTime, onStartChange, onStart }) {
  return <article className="sd-delivery">
    <div className="sd-delivery-head"><div><strong>{delivery.delivery_id}</strong><p>{delivery.origin_hub?.name} → {delivery.destination_hub?.name}</p></div><span>{delivery.total_quantity_kg?.toLocaleString()} / {delivery.truck_capacity_kg?.toLocaleString()} kg</span></div>
    <div className="sd-stats"><div><small>Road distance</small><b>{delivery.distance_km} km</b></div><div><small>Estimated time</small><b>{delivery.estimated_duration_minutes ?? delivery.duration_minutes} min</b></div><div><small>Total truck cost</small><b>৳{Number(delivery.total_transport_cost_bdt).toFixed(2)}</b></div><div><small>Orders</small><b>{delivery.allocations?.length || 0}</b></div></div>
    {['PLANNED', 'SCHEDULED'].includes(delivery.status) && <div className="sd-start-delivery"><label>Admin: choose present or future delivery start time <input type="datetime-local" value={startTime} onChange={e => onStartChange?.(e.target.value)} /></label><button type="button" className="sd-primary" disabled={!startTime} onClick={onStart}>{delivery.status === 'SCHEDULED' ? 'Update scheduled start' : 'Start now / schedule future delivery'} &amp; notify buyer ETA</button></div>}
    {delivery.status === 'SCHEDULED' && <div className="sd-alert">Scheduled to depart: {delivery.scheduled_start_at ? new Date(delivery.scheduled_start_at).toLocaleString() : '—'} · Estimated arrival: {delivery.estimated_arrival_at ? new Date(delivery.estimated_arrival_at).toLocaleString() : '—'}</div>}
    {delivery.status === 'IN_TRANSIT' && <div className="sd-alert sd-success">In transit · Started: {delivery.delivery_started_at ? new Date(delivery.delivery_started_at).toLocaleString() : '—'} · Estimated arrival: {delivery.estimated_arrival_at ? new Date(delivery.estimated_arrival_at).toLocaleString() : '—'}</div>}
    <RouteMap delivery={delivery} />
    <h3>Cost allocation by purchase (weight-based)</h3>
    <div className="sd-table-wrap"><table className="sd-table"><thead><tr><th>Purchase source</th><th>Buyer</th><th>Crop / Grade</th><th>Delivery window</th><th>Quantity</th><th>Allocated cost</th></tr></thead><tbody>{delivery.allocations?.map((a) => <tr key={a.order_id}><td>{a.order_id}</td><td>{a.buyer_name}</td><td>{a.crop_name || delivery.crop?.name || '—'} / {a.grade || delivery.grade || '—'}</td><td>{a.delivery_window || delivery.delivery_window || '—'}</td><td>{a.quantity_kg} kg</td><td>৳{Number(a.allocated_cost_bdt).toFixed(2)}</td></tr>)}</tbody></table></div>
    <p className="sd-muted">Route calculated by {delivery.route_source || 'OSRM'} using road-network data.</p>
  </article>;
}
