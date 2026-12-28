import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';

const API = '/api/v1/weather';

function getStoredUser() {
  try {
    return JSON.parse(localStorage.getItem('shashyaSetuUser') || 'null');
  } catch {
    return null;
  }
}

function defaultDeadlineLocal(hoursAhead = 72) {
  const dt = new Date(Date.now() + hoursAhead * 3600 * 1000);
  const offset = dt.getTimezoneOffset() * 60000;
  return new Date(dt.getTime() - offset).toISOString().slice(0, 16);
}

function isPoolEligible(advisory) {
  if (!advisory) return false;
  return (
    Boolean(advisory.popup_required) ||
    advisory.recommendation === 'HARVEST_EARLY' ||
    Number(advisory.risk_score) >= Number(advisory.risk_threshold)
  );
}

function badgeStyle(variant) {
  const map = {
    green: { bg: '#dcfce7', color: '#166534', border: '#86efac' },
    blue: { bg: '#dbeafe', color: '#1e40af', border: '#93c5fd' },
    amber: { bg: '#fef3c7', color: '#92400e', border: '#fcd34d' },
    red: { bg: '#fee2e2', color: '#991b1b', border: '#fca5a5' },
    purple: { bg: '#f3e8ff', color: '#6b21a8', border: '#d8b4fe' },
    gray: { bg: '#f1f5f9', color: '#334155', border: '#cbd5e1' },
  };
  const c = map[variant] || map.gray;
  return {
    display: 'inline-block',
    padding: '2px 8px',
    borderRadius: '999px',
    fontSize: '0.75rem',
    fontWeight: 700,
    backgroundColor: c.bg,
    color: c.color,
    border: `1px solid ${c.border}`,
    whiteSpace: 'nowrap',
  };
}

function recColor(rec) {
  if (rec === 'HARVEST_EARLY') return 'red';
  if (rec === 'HOLD') return 'amber';
  if (rec === 'NORMAL') return 'green';
  return 'gray';
}

export default function WeatherAdvisoryView() {
  const [user] = useState(getStoredUser);
  const role = user?.role;
  const token = user?.token;
  const isFarmer = role === 'FARMER';

  const [meta, setMeta] = useState({ regions: [], crops: [], farmers: [], hubs: [], default_risk_threshold: 0.6, ml_service: {} });
  const [state, setState] = useState({ kpis: {}, advisories: [], confirmations: [], weather_confirmations: [], marketplace_price_locks: [] });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState(null);

  const [popupAdvisory, setPopupAdvisory] = useState(null);
  const [existingPoolForPopup, setExistingPoolForPopup] = useState(null);
  const [eligibleListings, setEligibleListings] = useState([]);
  const [listingsLoading, setListingsLoading] = useState(false);
  const [decisionNote, setDecisionNote] = useState('');
  const [poolDraft, setPoolDraft] = useState({
    listingId: '',
    targetPriceBdt: '',
    minimumQuantityKg: '500',
    deadline: defaultDeadlineLocal(),
  });

  const [form, setForm] = useState({
    region_id: 'bogura',
    cropId: '',
    farmerId: '',
    hubId: '',
    delivery_window: 'WINDOW-2026-W1',
    risk_threshold: 0.6,
    simulate_storm: false,
  });

  function authConfig() {
    return {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    };
  }

  const loadAll = async () => {
    if (!token) {
      setBanner({ type: 'error', text: 'Your login session is missing. Please log in again.' });
      setLoading(false);
      return;
    }

    try {
      const [mRes, aRes] = await Promise.all([
        axios.get(`${API}/meta`, authConfig()),
        axios.get(`${API}/advisories`, authConfig()),
      ]);
      const m = mRes.data.data;
      setMeta(m);
      setState(aRes.data.data);
      setForm((prev) => ({
        ...prev,
        cropId: prev.cropId || m.crops?.[0]?._id || '',
        farmerId: isFarmer ? user._id : prev.farmerId,
      }));
    } catch (err) {
      setBanner({ type: 'error', text: err.response?.data?.message || 'Failed to load weather advisory data.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, role, user?._id]);

  function findWeatherConfirmationForAdvisory(advisory, weatherConfirmations = state.weather_confirmations) {
    return (weatherConfirmations || []).find(
      (c) =>
        c.source === 'WEATHER_ADVISORY' &&
        c.farmer_id === advisory.farmer?.user_id &&
        c.crop_id === advisory.crop?.crop_id &&
        c.delivery_window === advisory.delivery_window
    ) || null;
  }

  async function openDecisionModal(advisory, preloadedExisting = undefined) {
    const existing =
      preloadedExisting !== undefined ? preloadedExisting : findWeatherConfirmationForAdvisory(advisory);

    setExistingPoolForPopup(existing);
    setDecisionNote('');
    setEligibleListings([]);
    setPoolDraft({
      listingId: '',
      targetPriceBdt: '',
      minimumQuantityKg: '500',
      deadline: defaultDeadlineLocal(),
    });
    setPopupAdvisory(advisory);

    if (!isFarmer || existing || !isPoolEligible(advisory)) return;

    setListingsLoading(true);
    try {
      const res = await axios.get(
        `${API}/advisories/${encodeURIComponent(advisory.advisory_id)}/eligible-listings`,
        authConfig()
      );
      const rows = res.data.listings || [];
      setEligibleListings(rows);
      if (rows[0]) {
        setPoolDraft({
          listingId: rows[0]._id,
          targetPriceBdt: String(rows[0].asking_price_bdt),
          minimumQuantityKg: String(Math.min(500, rows[0].available_kg)),
          deadline: defaultDeadlineLocal(),
        });
      }
    } catch (err) {
      setBanner({ type: 'error', text: err.response?.data?.message || 'Could not load eligible listings.' });
    } finally {
      setListingsLoading(false);
    }
  }

  function handlePoolListingChange(listingId) {
    const selected = eligibleListings.find((row) => row._id === listingId);
    setPoolDraft((prev) => ({
      ...prev,
      listingId,
      targetPriceBdt: selected ? String(selected.asking_price_bdt) : '',
      minimumQuantityKg: selected ? String(Math.min(500, selected.available_kg)) : '500',
    }));
  }

  const handleGenerate = async (e) => {
    e.preventDefault();
    if (!form.hubId) {
      setBanner({ type: 'error', text: 'Please choose an active hub before running a forecast.' });
      return;
    }
    if (!isFarmer && !form.farmerId) {
      setBanner({ type: 'error', text: 'Please select a farmer account.' });
      return;
    }

    setBusy(true);
    setBanner(null);
    try {
      const payload = {
        ...form,
        risk_threshold: Number(form.risk_threshold),
      };
      if (isFarmer) {
        delete payload.farmerId;
      }

      const res = await axios.post(`${API}/advisories/generate`, payload, authConfig());
      const advisory = res.data.advisory;
      setBanner({
        type: advisory.popup_required ? 'warn' : 'success',
        text: res.data.message,
      });

      await loadAll();

      if (isFarmer && isPoolEligible(advisory)) {
        await openDecisionModal(advisory, res.data.existing_pool_confirmation || null);
      }
    } catch (err) {
      setBanner({
        type: 'error',
        text: err.response?.data?.message || 'Failed to generate weather advisory.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDecision = async (advisory, decision) => {
    if (decision === 'CREATE_DEMAND_POOL') {
      if (!poolDraft.listingId) {
        setBanner({ type: 'error', text: 'Select a crop listing to create the demand pool.' });
        return;
      }
      if (!poolDraft.deadline) {
        setBanner({ type: 'error', text: 'Choose a future reservation deadline.' });
        return;
      }
    }

    setBusy(true);
    setBanner(null);
    try {
      const body = {
        decision,
        note: decisionNote,
      };
      if (decision === 'CREATE_DEMAND_POOL') {
        body.listingId = poolDraft.listingId;
        body.targetPriceBdt = Number(poolDraft.targetPriceBdt);
        body.minimumQuantityKg = Number(poolDraft.minimumQuantityKg);
        body.deadline = new Date(poolDraft.deadline).toISOString();
      }

      const res = await axios.post(
        `${API}/advisories/${encodeURIComponent(advisory.advisory_id)}/decision`,
        body,
        authConfig()
      );

      setBanner({
        type: decision === 'CREATE_DEMAND_POOL' ? 'success' : 'info',
        text: res.data.message,
        showPoolLink: decision === 'CREATE_DEMAND_POOL',
      });
      setPopupAdvisory(null);
      setExistingPoolForPopup(null);
      setDecisionNote('');
      await loadAll();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err.response?.data?.message || 'Decision failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <div className="card">Loading Open-Meteo Weather Advisory...</div>;

  const ml = meta.ml_service || {};
  const mlOnline = Boolean(ml.online && ml.model_loaded);
  const latestAdvisory = state.advisories[0] || null;
  const selectedRegion = meta.regions.find((r) => r.id === form.region_id);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Header */}
      <div className="card" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}>
        <div>
          <h2 style={{ margin: 0 }}>Open-Meteo Weather Advisory &amp; Harvest Risk</h2>
          <p style={{ margin: '0.25rem 0 0', color: '#475569', fontSize: '0.9rem' }}>
            {mlOnline
              ? '72-hour forecast analysis using the live PyTorch GRU service (automatic rule-based fallback if offline).'
              : '72-hour forecast analysis currently running on the deterministic rule-based fallback (ML service on port 8001 is offline).'}
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={badgeStyle(mlOnline ? 'green' : 'amber')}>
            {mlOnline
              ? `ML Online: PyTorch GRU (${ml.model_meta?.val_accuracy != null ? `${(ml.model_meta.val_accuracy * 100).toFixed(1)}% val` : 'loaded'})`
              : 'ML Offline: Deterministic Fallback Active'}
          </span>
        </div>
      </div>

      {banner && (
        <div
          style={{
            padding: '0.85rem 1rem',
            borderRadius: '8px',
            fontWeight: 500,
            backgroundColor:
              banner.type === 'error' ? '#fee2e2' : banner.type === 'warn' ? '#fef3c7' : banner.type === 'info' ? '#dbeafe' : '#dcfce7',
            color:
              banner.type === 'error' ? '#991b1b' : banner.type === 'warn' ? '#92400e' : banner.type === 'info' ? '#1e40af' : '#166534',
            border: '1px solid currentColor',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.75rem',
            flexWrap: 'wrap',
          }}
        >
          <span>{banner.text}</span>
          {banner.showPoolLink && (
            <Link to="/demand-pools" style={{ color: 'inherit', fontWeight: 700, textDecoration: 'underline' }}>
              View on Demand Pools
            </Link>
          )}
        </div>
      )}

      {/* KPI Strip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '1rem' }}>
        <div className="card">
          <div style={kpiLabel}>Advisories Issued</div>
          <div style={kpiVal}>{state.kpis.total_advisories || 0}</div>
        </div>
        <div className="card">
          <div style={kpiLabel}>Popups Triggered</div>
          <div style={kpiVal}>{state.kpis.popup_triggered || 0}</div>
        </div>
        <div className="card">
          <div style={kpiLabel}>Held Decisions</div>
          <div style={kpiVal}>{state.kpis.held_decisions || 0}</div>
        </div>
        <div className="card">
          <div style={kpiLabel}>Weather Pools Created</div>
          <div style={kpiVal}>{state.kpis.pools_created || 0}</div>
        </div>
        <div className="card">
          <div style={kpiLabel}>Marketplace Locks</div>
          <div style={kpiVal}>{state.kpis.marketplace_price_locked || 0}</div>
        </div>
        <div className="card">
          <div style={kpiLabel}>Fallback Runs</div>
          <div style={kpiVal}>{state.kpis.fallback_count || 0}</div>
        </div>
      </div>

      {/* Fetch & Evaluate Form */}
      <form onSubmit={handleGenerate} className="card">
        <h3 style={{ marginTop: 0 }}>Fetch Forecast &amp; Run Harvest Risk Advisory</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))', gap: '0.85rem' }}>
          <label style={labelStyle}>
            Region (Open-Meteo Coordinates)
            <select
              value={form.region_id}
              onChange={(e) => setForm({ ...form, region_id: e.target.value })}
              style={inputStyle}
            >
              {meta.regions.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.latitude.toFixed(2)}, {r.longitude.toFixed(2)})
                </option>
              ))}
            </select>
          </label>

          <label style={labelStyle}>
            Crop
            <select
              value={form.cropId}
              onChange={(e) => setForm({ ...form, cropId: e.target.value })}
              style={inputStyle}
              required
            >
              {meta.crops.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.name} ({c.bangla_name})
                </option>
              ))}
            </select>
          </label>

          {isFarmer ? (
            <div style={labelStyle}>
              Logged-in Farmer
              <div style={{ ...inputStyle, backgroundColor: '#f8fafc' }}>
                {user?.name} ({user?.district || 'No district'})
              </div>
            </div>
          ) : (
            <label style={labelStyle}>
              Farmer
              <select
                value={form.farmerId}
                onChange={(e) => setForm({ ...form, farmerId: e.target.value })}
                style={inputStyle}
                required
              >
                <option value="">Select farmer...</option>
                {meta.farmers.map((f) => (
                  <option key={f._id} value={f._id}>
                    {f.name} ({f.district})
                  </option>
                ))}
              </select>
            </label>
          )}

          <label style={labelStyle}>
            Hub
            <select
              value={form.hubId}
              onChange={(e) => setForm({ ...form, hubId: e.target.value })}
              style={inputStyle}
              required
            >
              <option value="">Select active hub...</option>
              {meta.hubs.map((h) => (
                <option key={h._id} value={h._id}>
                  {h.name} ({h.district})
                </option>
              ))}
            </select>
          </label>

          <label style={labelStyle}>
            Delivery Window
            <select
              value={form.delivery_window}
              onChange={(e) => setForm({ ...form, delivery_window: e.target.value })}
              style={inputStyle}
            >
              <option value="WINDOW-2026-W1">WINDOW-2026-W1</option>
              <option value="WINDOW-2026-W2">WINDOW-2026-W2</option>
            </select>
          </label>

          <label style={labelStyle}>
            Popup Risk Threshold (0.0 – 1.0)
            <input
              type="number"
              min="0"
              max="1"
              step="0.05"
              value={form.risk_threshold}
              onChange={(e) => setForm({ ...form, risk_threshold: e.target.value })}
              style={inputStyle}
            />
          </label>
        </div>

        <div style={{ marginTop: '0.85rem', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.85rem', color: '#475569' }}>
            <input
              type="checkbox"
              checked={form.simulate_storm}
              onChange={(e) => setForm({ ...form, simulate_storm: e.target.checked })}
            />
            Demo Mode: Simulate heavy monsoon storm (overrides live Open-Meteo to test popup in dry winter)
          </label>

          <button type="submit" disabled={busy} style={primaryBtnStyle}>
            {busy ? 'Analyzing Forecast...' : `Fetch Forecast & Evaluate (${selectedRegion?.district || 'Region'})`}
          </button>
        </div>
      </form>

      {/* Latest Snapshot Preview */}
      {latestAdvisory?.snapshot?.sequence_24x4?.length > 0 && (
        <div className="card" style={{ overflowX: 'auto' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.6rem', flexWrap: 'wrap', gap: '0.5rem' }}>
            <h3 style={{ margin: 0 }}>
              Latest 72h Weather Snapshot ({latestAdvisory.snapshot.snapshot_id} • {latestAdvisory.region_name})
            </h3>
            <span style={badgeStyle(latestAdvisory.snapshot.source === 'OPEN_METEO' ? 'blue' : 'purple')}>
              {latestAdvisory.snapshot.source}
            </span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.6rem', fontSize: '0.88rem' }}>
            <div>Avg Temp: <strong>{latestAdvisory.weather_summary?.avg_temp_c}°C</strong> (Max {latestAdvisory.weather_summary?.max_temp_c}°C)</div>
            <div>72h Rain: <strong>{latestAdvisory.weather_summary?.total_rain_mm} mm</strong></div>
            <div>Peak 3h Rain: <strong>{latestAdvisory.weather_summary?.peak_3h_rain_mm} mm</strong></div>
            <div>Avg Humidity: <strong>{latestAdvisory.weather_summary?.avg_humidity_pct}%</strong></div>
            <div>Peak Wind Gust: <strong>{latestAdvisory.weather_summary?.max_wind_gust_kmh} km/h</strong></div>
          </div>
        </div>
      )}

      {/* Advisories Table */}
      <div className="card" style={{ overflowX: 'auto' }}>
        <h3 style={{ marginTop: 0 }}>Harvest Advisories &amp; Farmer Decisions</h3>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
          <thead>
            <tr>
              <th style={thStyle}>Advisory</th>
              <th style={thStyle}>Farmer / Hub</th>
              <th style={thStyle}>Region / Crop / Window</th>
              <th style={thStyle}>Risk Score</th>
              <th style={thStyle}>Recommendation</th>
              <th style={thStyle}>Model Source</th>
              <th style={thStyle}>Decision / Status</th>
              <th style={thStyle}>Action</th>
            </tr>
          </thead>
          <tbody>
            {state.advisories.length === 0 ? (
              <tr>
                <td colSpan={8} style={tdStyle}>No advisories yet. Click Fetch Forecast above to generate one.</td>
              </tr>
            ) : (
              state.advisories.map((a) => {
                const eligible = isPoolEligible(a);
                const canDecide = isFarmer && eligible && !a.demand_pool_created && a.farmer?._id === user?._id;
                return (
                  <tr key={a.advisory_id}>
                    <td style={tdStyle}>
                      <code>{a.advisory_id}</code>
                      <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                        {new Date(a.createdAt).toLocaleString()}
                      </div>
                    </td>
                    <td style={tdStyle}>
                      <div>{a.farmer?.name || '—'}</div>
                      <div style={{ fontSize: '0.78rem', color: '#64748b' }}>{a.hub?.name || 'No hub'}</div>
                    </td>
                    <td style={tdStyle}>
                      <strong>{a.crop?.name}</strong> • {a.delivery_window}
                      <div style={{ fontSize: '0.8rem', color: '#64748b' }}>{a.region_name}</div>
                    </td>
                    <td style={tdStyle}>
                      <strong>{a.risk_score.toFixed(2)}</strong>
                      <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Threshold {a.risk_threshold.toFixed(2)}</div>
                    </td>
                    <td style={tdStyle}>
                      <span style={badgeStyle(recColor(a.recommendation))}>{a.recommendation}</span>
                    </td>
                    <td style={tdStyle}>
                      <span style={badgeStyle(a.model_source === 'PYTORCH_GRU' ? 'green' : 'amber')}>
                        {a.model_source}
                      </span>
                    </td>
                    <td style={tdStyle}>
                      {a.demand_pool_created ? (
                        <>
                          <span style={badgeStyle('purple')}>DEMAND_POOL_CREATED</span>
                          <div style={{ fontSize: '0.78rem', marginTop: '2px' }}>
                            <Link to="/demand-pools"><code>{a.demand_pool?.pool_id || a.demand_pool_confirmation?.reference_id}</code></Link>
                          </div>
                        </>
                      ) : a.farmer_decision === 'HOLD' ? (
                        <span style={badgeStyle('blue')}>HOLD</span>
                      ) : (
                        <span style={badgeStyle(eligible ? 'amber' : 'gray')}>
                          {eligible ? 'AWAITING_POPUP_DECISION' : 'NO_ACTION_NEEDED'}
                        </span>
                      )}
                    </td>
                    <td style={tdStyle}>
                      {canDecide ? (
                        <button type="button" onClick={() => openDecisionModal(a)} style={secondaryBtnStyle}>
                          Review / Decide
                        </button>
                      ) : a.demand_pool_created ? (
                        <Link to="/demand-pools" style={{ fontSize: '0.82rem', fontWeight: 600 }}>Open Pool</Link>
                      ) : (
                        <span style={{ fontSize: '0.78rem', color: '#64748b' }}>
                          {eligible ? 'Owner only' : 'No trigger'}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Weather-Triggered Pools & Marketplace Locks Feed */}
      <div className="card" style={{ overflowX: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.65rem' }}>
          <div>
            <h3 style={{ margin: 0 }}>Weather-Triggered Demand Pools &amp; Marketplace Price Locks</h3>
            <p style={{ margin: '0.25rem 0 0', color: '#64748b', fontSize: '0.82rem' }}>
              Marketplace price locks are listed separately for visibility and do not block weather pool creation or count toward Weather Pools Created.
            </p>
          </div>
          <code style={{ fontSize: '0.8rem', color: '#475569' }}>GET /api/v1/weather/demand-pool-confirmation</code>
        </div>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
          <thead>
            <tr>
              <th style={thStyle}>Source / Status</th>
              <th style={thStyle}>Pool ID</th>
              <th style={thStyle}>Advisory</th>
              <th style={thStyle}>Farmer / Crop</th>
              <th style={thStyle}>Quantity / Buyers</th>
              <th style={thStyle}>Target Price / Window</th>
              <th style={thStyle}>Region / Note</th>
            </tr>
          </thead>
          <tbody>
            {state.confirmations.length === 0 ? (
              <tr>
                <td colSpan={7} style={tdStyle}>No weather-triggered pools or price-locked marketplace pools found.</td>
              </tr>
            ) : (
              state.confirmations.map((c) => (
                <tr key={`${c.source}-${c.reference_id}`}>
                  <td style={tdStyle}>
                    <span style={badgeStyle(c.source === 'MARKETPLACE_PRICE_LOCK' ? 'purple' : 'green')}>
                      {c.source === 'MARKETPLACE_PRICE_LOCK' ? 'MARKETPLACE PRICE LOCK' : 'WEATHER ADVISORY'}
                    </span>
                    <div style={{ marginTop: 3, fontSize: '0.76rem' }}>{c.pool_status || c.status}</div>
                  </td>
                  <td style={tdStyle}>
                    <Link to="/demand-pools"><code>{c.pool_id || c.reference_id}</code></Link>
                  </td>
                  <td style={tdStyle}><code>{c.advisory_id}</code></td>
                  <td style={tdStyle}>
                    <strong>{c.crop_name}</strong>
                    <div style={{ fontSize: '0.76rem', color: '#64748b' }}>{c.farmer_name || '—'}</div>
                  </td>
                  <td style={tdStyle}>
                    {c.total_quantity_kg != null ? `${Number(c.total_quantity_kg).toLocaleString()} kg` : '—'}
                    {c.total_buyers != null && <div style={{ fontSize: '0.76rem', color: '#64748b' }}>{c.total_buyers} buyer(s)</div>}
                  </td>
                  <td style={tdStyle}>
                    {c.target_price_bdt != null ? `BDT ${Number(c.target_price_bdt).toLocaleString()}/kg` : '—'}
                    <div style={{ fontSize: '0.76rem', color: '#64748b' }}>{c.delivery_window || '—'}</div>
                  </td>
                  <td style={tdStyle}>
                    {c.region_name || '—'}
                    <div style={{ fontSize: '0.76rem', color: '#64748b' }}>{c.message || 'Demand pool recorded'}</div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Advisory Decision Popup Modal */}
      {popupAdvisory && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
            zIndex: 1000,
          }}
        >
          <div className="card" style={{ maxWidth: '580px', width: '100%', boxShadow: '0 20px 50px rgba(0,0,0,0.25)', maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
              <span style={badgeStyle(recColor(popupAdvisory.recommendation))}>
                {popupAdvisory.recommendation} • Risk {popupAdvisory.risk_score.toFixed(2)}
              </span>
              <span style={badgeStyle(popupAdvisory.model_source === 'PYTORCH_GRU' ? 'green' : 'amber')}>
                {popupAdvisory.model_source}
              </span>
            </div>

            <h3 style={{ margin: '0.35rem 0' }}>
              Harvest Advisory Alert — {popupAdvisory.crop?.name} ({popupAdvisory.delivery_window})
            </h3>
            <p style={{ margin: '0.25rem 0 0.85rem', color: '#334155', fontSize: '0.9rem' }}>
              {popupAdvisory.explanation}
            </p>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', fontSize: '0.85rem', backgroundColor: '#f8fafc', padding: '0.75rem', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
              <div>72h Rain: <strong>{popupAdvisory.weather_summary?.total_rain_mm} mm</strong></div>
              <div>Peak 3h Rain: <strong>{popupAdvisory.weather_summary?.peak_3h_rain_mm} mm</strong></div>
              <div>Avg Humidity: <strong>{popupAdvisory.weather_summary?.avg_humidity_pct}%</strong></div>
              <div>Max Wind Gust: <strong>{popupAdvisory.weather_summary?.max_wind_gust_kmh} km/h</strong></div>
            </div>

            {existingPoolForPopup ? (
              <div style={{ marginTop: '0.75rem', padding: '0.65rem 0.8rem', borderRadius: '6px', backgroundColor: '#dbeafe', color: '#1e40af', fontSize: '0.85rem' }}>
                <strong>Already Created:</strong> Your weather-triggered demand pool <code>{existingPoolForPopup.pool_id || existingPoolForPopup.reference_id}</code> exists for{' '}
                {popupAdvisory.crop?.name} in {popupAdvisory.delivery_window}. Duplicate creation is blocked.
              </div>
            ) : (
              <div style={{ marginTop: '0.85rem', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <label style={{ ...labelStyle, gridColumn: '1 / -1' }}>
                  Crop Listing to Publish in Demand Pool
                  {listingsLoading ? (
                    <span style={{ fontSize: '0.85rem', color: '#64748b' }}>Loading your available listings...</span>
                  ) : eligibleListings.length === 0 ? (
                    <div style={{ padding: '0.65rem', borderRadius: '6px', backgroundColor: '#fef3c7', color: '#92400e', fontSize: '0.84rem' }}>
                      No eligible {popupAdvisory.crop?.name} listing available (listings already in an active pool or sold out are excluded).{' '}
                      <Link to="/farmer" style={{ color: 'inherit', fontWeight: 700, textDecoration: 'underline' }}>Add a crop listing</Link> first.
                    </div>
                  ) : (
                    <select
                      value={poolDraft.listingId}
                      onChange={(e) => handlePoolListingChange(e.target.value)}
                      style={inputStyle}
                    >
                      {eligibleListings.map((l) => (
                        <option key={l._id} value={l._id}>
                          {l.listing_id} • Grade {l.grade} • {l.available_kg} kg • {l.hub?.name || 'Hub'}
                        </option>
                      ))}
                    </select>
                  )}
                </label>

                <label style={labelStyle}>
                  Target Price (BDT/kg)
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={poolDraft.targetPriceBdt}
                    onChange={(e) => setPoolDraft({ ...poolDraft, targetPriceBdt: e.target.value })}
                    style={inputStyle}
                  />
                </label>

                <label style={labelStyle}>
                  Min Combined Quantity (kg)
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={poolDraft.minimumQuantityKg}
                    onChange={(e) => setPoolDraft({ ...poolDraft, minimumQuantityKg: e.target.value })}
                    style={inputStyle}
                  />
                </label>

                <label style={{ ...labelStyle, gridColumn: '1 / -1' }}>
                  Reservation Deadline (Minimum 3 unique buyers required)
                  <input
                    type="datetime-local"
                    min={defaultDeadlineLocal(1)}
                    value={poolDraft.deadline}
                    onChange={(e) => setPoolDraft({ ...poolDraft, deadline: e.target.value })}
                    style={inputStyle}
                  />
                </label>
              </div>
            )}

            <label style={{ ...labelStyle, marginTop: '0.85rem' }}>
              Decision Note (optional)
              <input
                type="text"
                placeholder="e.g. Pre-monsoon alert acknowledged..."
                value={decisionNote}
                onChange={(e) => setDecisionNote(e.target.value)}
                style={inputStyle}
              />
            </label>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', marginTop: '1.1rem', flexWrap: 'wrap' }}>
              <button type="button" disabled={busy} onClick={() => setPopupAdvisory(null)} style={secondaryBtnStyle}>
                Close
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleDecision(popupAdvisory, 'HOLD')}
                style={{ ...secondaryBtnStyle, borderColor: '#2563eb', color: '#1d4ed8' }}
              >
                HOLD (No Pool)
              </button>
              <button
                type="button"
                disabled={busy || Boolean(existingPoolForPopup) || eligibleListings.length === 0}
                onClick={() => handleDecision(popupAdvisory, 'CREATE_DEMAND_POOL')}
                style={{
                  ...primaryBtnStyle,
                  opacity: existingPoolForPopup || eligibleListings.length === 0 ? 0.55 : 1,
                  cursor: existingPoolForPopup || eligibleListings.length === 0 ? 'not-allowed' : 'pointer',
                }}
              >
                Create Real Demand Pool
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const inputStyle = {
  padding: '0.5rem 0.65rem',
  borderRadius: '6px',
  border: '1px solid #cbd5e1',
  fontSize: '0.9rem',
  backgroundColor: '#ffffff',
  color: '#0f172a',
};

const primaryBtnStyle = {
  padding: '0.55rem 1rem',
  borderRadius: '6px',
  border: 'none',
  backgroundColor: '#15803d',
  color: '#ffffff',
  fontWeight: 600,
  cursor: 'pointer',
};

const secondaryBtnStyle = {
  padding: '0.45rem 0.85rem',
  borderRadius: '6px',
  border: '1px solid #cbd5e1',
  backgroundColor: '#f8fafc',
  color: '#0f172a',
  fontWeight: 600,
  cursor: 'pointer',
  fontSize: '0.85rem',
};

const kpiLabel = { fontSize: '0.78rem', fontWeight: 700, textTransform: 'uppercase', color: '#64748b' };
const kpiVal = { fontSize: '1.45rem', fontWeight: 800, color: '#0f172a', marginTop: '0.2rem' };
const labelStyle = { display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.85rem', fontWeight: 600, color: '#334155' };

const thStyle = {
  textAlign: 'left',
  padding: '0.6rem 0.65rem',
  borderBottom: '2px solid #e2e8f0',
  backgroundColor: '#f8fafc',
  color: '#334155',
  fontWeight: 700,
  whiteSpace: 'nowrap',
};

const tdStyle = {
  padding: '0.6rem 0.65rem',
  borderBottom: '1px solid #e2e8f0',
  verticalAlign: 'top',
};