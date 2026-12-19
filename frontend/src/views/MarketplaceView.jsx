import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import {
  Search,
  Plus,
  TrendingDown,
  TrendingUp,
  CheckCircle2,
  MapPin,
  Package,
  Scale,
  ShoppingCart,
} from 'lucide-react';

const API_BASE = '/api/v1/market';
const COMMERCE_API = '/api/v1/commerce';
const BUYER_STORAGE_KEY = 'krishi_active_buyer_id';

export default function MarketplaceView() {
  const [listings, setListings] = useState([]);
  const [benchmarks, setBenchmarks] = useState([]);
  const [meta, setMeta] = useState({ crops: [], hubs: [], farmers: [], districts: [] });
  const [buyers, setBuyers] = useState([]);
  const [activeBuyerId, setActiveBuyerId] = useState(() => localStorage.getItem(BUYER_STORAGE_KEY) || '');
  const [cartSummary, setCartSummary] = useState({ item_count: 0, subtotal_bdt: 0 });
  const [cartQtys, setCartQtys] = useState({});
  const [addingId, setAddingId] = useState(null);

  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [showBenchmarks, setShowBenchmarks] = useState(true);
  const [routingNotice, setRoutingNotice] = useState(null);

  // Filters
  const [filters, setFilters] = useState({
    search: '',
    category: '',
    grade: '',
    district: '',
    sort: 'newest',
  });

  // New listing form state
  const [form, setForm] = useState({
    farmerId: '',
    cropId: '',
    hubId: '',
    grade: 'A',
    quantity_kg: '',
    asking_price_bdt: '',
    harvest_date: new Date().toISOString().split('T')[0],
  });
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const fetchListings = async (activeFilters = filters) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      Object.entries(activeFilters).forEach(([k, v]) => {
        if (v) params.append(k, v);
      });
      const res = await axios.get(`${API_BASE}/listings?${params.toString()}`);
      setListings(res.data.data || []);
    } catch (err) {
      console.error('Failed to load listings:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchCartSummary = async (buyerId) => {
    if (!buyerId) return;
    try {
      const res = await axios.get(`${COMMERCE_API}/cart?buyerId=${buyerId}`);
      setCartSummary(res.data.data || { item_count: 0, subtotal_bdt: 0 });
    } catch {
      setCartSummary({ item_count: 0, subtotal_bdt: 0 });
    }
  };

  useEffect(() => {
    Promise.all([
      axios.get(`${API_BASE}/benchmarks`),
      axios.get(`${API_BASE}/meta`),
      axios.get(`${COMMERCE_API}/meta`),
    ])
      .then(([bRes, mRes, cRes]) => {
        setBenchmarks(bRes.data.data || []);
        const m = mRes.data.data || { crops: [], hubs: [], farmers: [], districts: [] };
        setMeta(m);
        setForm((prev) => ({
          ...prev,
          farmerId: m.farmers[0]?._id || '',
          cropId: m.crops[0]?._id || '',
          hubId: m.hubs[0]?._id || '',
        }));

        const buyerList = cRes.data.data?.buyers || [];
        setBuyers(buyerList);
        const saved = localStorage.getItem(BUYER_STORAGE_KEY);
        const validSaved = buyerList.find((b) => b._id === saved);
        const chosen = validSaved?._id || buyerList[0]?._id || '';
        setActiveBuyerId(chosen);
        if (chosen) localStorage.setItem(BUYER_STORAGE_KEY, chosen);
      })
      .catch((err) => console.error('Failed to load market metadata:', err));
  }, []);

  useEffect(() => {
    if (activeBuyerId) {
      localStorage.setItem(BUYER_STORAGE_KEY, activeBuyerId);
      fetchCartSummary(activeBuyerId);
    }
  }, [activeBuyerId]);

  useEffect(() => {
    const timer = setTimeout(() => fetchListings(filters), 200);
    return () => clearTimeout(timer);
  }, [filters]);

  const activeFormBenchmark = benchmarks.find(
    (b) => b.crop?._id === form.cropId && b.grade === form.grade
  );

  const handleCreateListing = async (e) => {
    e.preventDefault();
    setFormError('');
    setRoutingNotice(null);
    setSubmitting(true);
    try {
      const res = await axios.post(`${API_BASE}/listings`, form);
      const routing = res.data.routing;

      if (routing && !routing.valid) {
        setRoutingNotice({ type: 'error', text: res.data.message });
      } else if (routing?.market_channel === 'WHOLESALE') {
        setRoutingNotice({
          type: 'info',
          text: `${res.data.message} View it in the Double Auction tab.`,
        });
      } else {
        setRoutingNotice({ type: 'success', text: res.data.message || 'Listing published to Retail Marketplace.' });
      }

      setShowForm(false);
      setForm((prev) => ({ ...prev, quantity_kg: '', asking_price_bdt: '' }));
      await fetchListings(filters);
    } catch (err) {
      setFormError(err.response?.data?.message || 'Could not create listing.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddToCart = async (item) => {
    if (!activeBuyerId) {
      setRoutingNotice({ type: 'error', text: 'Select a buyer account before adding items to the cart.' });
      return;
    }
    const qty = Number(cartQtys[item._id] ?? 10);
    setAddingId(item._id);
    setRoutingNotice(null);
    try {
      const res = await axios.post(`${COMMERCE_API}/cart/items`, {
        buyerId: activeBuyerId,
        listingId: item._id,
        quantity_kg: qty,
      });
      setCartSummary(res.data.data);
      setRoutingNotice({
        type: 'success',
        text: `Added ${qty} kg of ${item.crop?.name} to cart. Open Cart to checkout.`,
      });
    } catch (err) {
      setRoutingNotice({
        type: 'error',
        text: err.response?.data?.message || 'Could not add item to cart.',
      });
    } finally {
      setAddingId(null);
    }
  };

  const renderFairnessBadge = (bm) => {
    if (!bm || bm.fairness_tag === 'NO_BENCHMARK') {
      return <span className="badge badge-neutral">No DAM Benchmark</span>;
    }
    if (bm.fairness_tag === 'BELOW_BENCHMARK') {
      return (
        <span className="badge badge-good">
          <TrendingDown size={14} /> {Math.abs(bm.diff_pct)}% below DAM
        </span>
      );
    }
    if (bm.fairness_tag === 'ABOVE_BENCHMARK') {
      return (
        <span className="badge badge-warn">
          <TrendingUp size={14} /> +{bm.diff_pct}% above DAM
        </span>
      );
    }
    return (
      <span className="badge badge-fair">
        <CheckCircle2 size={14} /> Fair ({bm.diff_pct > 0 ? `+${bm.diff_pct}%` : `${bm.diff_pct}%`})
      </span>
    );
  };

  return (
    <div>
      {/* Header Row */}
      <div className="section-header" style={{ flexWrap: 'wrap', gap: '0.75rem' }}>
        <div>
          <h1 className="page-title">Retail Crop Marketplace &amp; DAM Benchmarks</h1>
          <p className="page-subtitle">
            Showing retail storefront lots only. Bulk lots at or above each crop&apos;s wholesale threshold route automatically to the Double Auction tab.
          </p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.6rem' }}>
          <select
            value={activeBuyerId}
            onChange={(e) => setActiveBuyerId(e.target.value)}
            title="Active Buyer for Cart"
            style={{
              padding: '0.5rem 0.65rem',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
              fontSize: '0.9rem',
              backgroundColor: '#ffffff',
            }}
          >
            {buyers.map((b) => (
              <option key={b._id} value={b._id}>
                Buyer: {b.name}
              </option>
            ))}
          </select>

          <Link
            to="/cart"
            className="btn btn-primary"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', textDecoration: 'none' }}
          >
            <ShoppingCart size={16} />
            Cart ({cartSummary.item_count}) • ৳{Number(cartSummary.subtotal_bdt || 0).toLocaleString()}
          </Link>

          <button className="btn btn-outline" onClick={() => setShowBenchmarks((v) => !v)}>
            <Scale size={16} /> {showBenchmarks ? 'Hide Benchmarks' : 'Show Benchmarks'}
          </button>
          <button className="btn btn-outline" onClick={() => setShowForm((v) => !v)}>
            <Plus size={16} /> {showForm ? 'Close Form' : 'Post Crop Listing'}
          </button>
        </div>
      </div>

      {/* Routing / Cart Feedback Banner */}
      {routingNotice && (
        <div
          style={{
            marginBottom: '1rem',
            padding: '0.85rem 1rem',
            borderRadius: '8px',
            fontWeight: 500,
            backgroundColor:
              routingNotice.type === 'error'
                ? '#fee2e2'
                : routingNotice.type === 'info'
                ? '#dbeafe'
                : '#dcfce7',
            color:
              routingNotice.type === 'error'
                ? '#991b1b'
                : routingNotice.type === 'info'
                ? '#1e40af'
                : '#166534',
            border: '1px solid currentColor',
          }}
        >
          {routingNotice.text}
        </div>
      )}

      {/* Verified DAM Benchmark Ticker */}
      {showBenchmarks && (
        <div className="card" style={{ marginBottom: '1.25rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
            <strong style={{ fontSize: '0.95rem' }}>Market price benchmarks (BDT / kg)</strong>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Latest stored price by crop and grade</span>
          </div>
          <div className="benchmark-strip">
            {benchmarks.map((b) => (
              <div key={b._id} className="benchmark-chip">
                <div className="benchmark-crop">
                  {b.crop?.name} <span className="grade-pill">Grade {b.grade}</span>
                </div>
                <small>{b.source}</small>
                <div className="benchmark-price">৳{b.benchmark_price_bdt.toFixed(2)} / {b.crop?.unit || 'kg'}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Post New Listing Form */}
      {showForm && (
        <form className="card" style={{ marginBottom: '1.25rem' }} onSubmit={handleCreateListing}>
          <h3 style={{ marginBottom: '1rem' }}>Post New Farmer Crop Listing</h3>
          {formError && <div className="alert-error">{formError}</div>}

          <div className="form-grid">
            <label className="form-field">
              <span>Farmer</span>
              <select value={form.farmerId} onChange={(e) => setForm({ ...form, farmerId: e.target.value })} required>
                {meta.farmers.map((f) => (
                  <option key={f._id} value={f._id}>{f.name} ({f.district})</option>
                ))}
              </select>
            </label>

            <label className="form-field">
              <span>Crop</span>
              <select value={form.cropId} onChange={(e) => setForm({ ...form, cropId: e.target.value })} required>
                {meta.crops.map((c) => (
                  <option key={c._id} value={c._id}>{c.name} ({c.bangla_name})</option>
                ))}
              </select>
            </label>

            <label className="form-field">
              <span>Quality Grade</span>
              <select value={form.grade} onChange={(e) => setForm({ ...form, grade: e.target.value })}>
                <option value="A">Grade A (Premium)</option>
                <option value="B">Grade B (Standard)</option>
                <option value="C">Grade C (Economy)</option>
              </select>
            </label>

            <label className="form-field">
              <span>Collection / Pickup Hub</span>
              <select value={form.hubId} onChange={(e) => setForm({ ...form, hubId: e.target.value })} required>
                {meta.hubs.map((h) => (
                  <option key={h._id} value={h._id}>{h.name} ({h.district})</option>
                ))}
              </select>
            </label>

            <label className="form-field">
              <span>Quantity (kg)</span>
              <input
                type="number"
                min="1"
                placeholder="e.g. 150 (Retail) or 600 (Wholesale)"
                value={form.quantity_kg}
                onChange={(e) => setForm({ ...form, quantity_kg: e.target.value })}
                required
              />
            </label>

            <label className="form-field">
              <span>Asking Price (BDT / kg)</span>
              <input
                type="number"
                step="0.5"
                min="1"
                placeholder="e.g. 68"
                value={form.asking_price_bdt}
                onChange={(e) => setForm({ ...form, asking_price_bdt: e.target.value })}
                required
              />
            </label>

            <label className="form-field">
              <span>Harvest Date</span>
              <input
                type="date"
                value={form.harvest_date}
                onChange={(e) => setForm({ ...form, harvest_date: e.target.value })}
              />
            </label>
          </div>

          <div className="guidance-box">
            {activeFormBenchmark ? (
              <span>
                <strong>DAM Price Guidance:</strong> Verified benchmark for{' '}
                <strong>{activeFormBenchmark.crop?.name} (Grade {activeFormBenchmark.grade})</strong> is{' '}
                <strong>৳{activeFormBenchmark.benchmark_price_bdt.toFixed(2)}/kg</strong>.
              </span>
            ) : (
              <span>No verified DAM benchmark recorded yet for this crop and grade combination.</span>
            )}
          </div>

          <div style={{ marginTop: '1rem', display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
            <button type="button" className="btn btn-outline" onClick={() => setShowForm(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Publishing...' : 'Publish Listing'}
            </button>
          </div>
        </form>
      )}

      {/* Filter Bar */}
      <div className="card filter-bar">
        <div className="search-box">
          <Search size={16} color="var(--text-muted)" />
          <input
            type="text"
            placeholder="Search crop, Bangla name, farmer, or hub..."
            value={filters.search}
            onChange={(e) => setFilters({ ...filters, search: e.target.value })}
          />
        </div>

        <select value={filters.category} onChange={(e) => setFilters({ ...filters, category: e.target.value })}>
          <option value="">All Categories</option>
          <option value="Grain">Grain</option>
          <option value="Vegetable">Vegetable</option>
          <option value="Spice">Spice</option>
        </select>

        <select value={filters.grade} onChange={(e) => setFilters({ ...filters, grade: e.target.value })}>
          <option value="">All Grades</option>
          <option value="A">Grade A</option>
          <option value="B">Grade B</option>
          <option value="C">Grade C</option>
        </select>

        <select value={filters.district} onChange={(e) => setFilters({ ...filters, district: e.target.value })}>
          <option value="">All Districts</option>
          {meta.districts.map((d) => (
            <option key={d} value={d}>{d}</option>
          ))}
        </select>

        <select value={filters.sort} onChange={(e) => setFilters({ ...filters, sort: e.target.value })}>
          <option value="newest">Sort: Newest</option>
          <option value="best_deal">Sort: Best vs. Benchmark</option>
          <option value="price_asc">Sort: Price Low → High</option>
          <option value="price_desc">Sort: Price High → Low</option>
        </select>
      </div>

      {/* Listings Grid */}
      {loading ? (
        <div className="card" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>Loading retail listings...</div>
      ) : listings.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
          No retail crop listings match your current filters.
        </div>
      ) : (
        <div className="listings-grid">
          {listings.map((item) => {
            const liveRetailKg = Math.max(
              0,
              Math.min(Number(item.retail_qty_kg ?? item.available_kg ?? 0), Number(item.available_kg ?? 0))
            );
            const isOutOfStock = liveRetailKg <= 0;

            return (
              <div key={item._id} className="card listing-card">
                <div className="listing-top">
                  <div>
                    <span className="listing-id">
                      {item.listing_id} • {item.crop?.category} •{' '}
                      {item.market_channel === 'SPLIT' ? 'SPLIT (RETAIL SHARE)' : 'RETAIL'}
                    </span>
                    <h3 className="listing-title">
                      {item.crop?.name} <span className="bangla-name">{item.crop?.bangla_name}</span>
                    </h3>
                  </div>
                  <span className="grade-badge">Grade {item.grade}</span>
                </div>

                <div className="price-row">
                  <div>
                    <div className="asking-price">
                      ৳{item.asking_price_bdt.toFixed(2)} <span>/ {item.crop?.unit || 'kg'}</span>
                    </div>
                    <div className="benchmark-sub">
                      {item.benchmark?.benchmark_price_bdt
                        ? `DAM Benchmark: ৳${item.benchmark.benchmark_price_bdt.toFixed(2)}/kg`
                        : 'DAM Benchmark: N/A'}
                    </div>
                  </div>
                  {renderFairnessBadge(item.benchmark)}
                </div>

                <div className="listing-meta">
                  <div>
                    <Package size={15} /> Retail Available:{' '}
                    <strong>{liveRetailKg.toLocaleString()} kg</strong>
                    {item.market_channel === 'SPLIT'
                      ? ` (${item.wholesale_qty_kg.toLocaleString()} kg in Wholesale Auction)`
                      : ` (of ${item.quantity_kg.toLocaleString()} kg)`}
                  </div>
                  <div>
                    <MapPin size={15} /> Hub: <strong>{item.hub?.name}</strong> ({item.hub?.district})
                  </div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                    Farmer: {item.farmer?.name} ({item.farmer?.district}) • Harvested{' '}
                    {new Date(item.harvest_date).toLocaleDateString()}
                  </div>
                </div>

                {/* Add to Cart Controls */}
                <div
                  style={{
                    marginTop: '0.85rem',
                    paddingTop: '0.75rem',
                    borderTop: '1px solid #e2e8f0',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                  }}
                >
                  <input
                    type="number"
                    min="1"
                    step="1"
                    max={liveRetailKg || 1}
                    disabled={isOutOfStock}
                    value={cartQtys[item._id] ?? Math.min(10, liveRetailKg || 1)}
                    onChange={(e) => setCartQtys({ ...cartQtys, [item._id]: e.target.value })}
                    style={{
                      width: '80px',
                      padding: '0.45rem 0.55rem',
                      borderRadius: '6px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.9rem',
                    }}
                    title="Quantity in kg"
                  />
                  <span style={{ fontSize: '0.85rem', color: '#475569' }}>kg</span>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={isOutOfStock || addingId === item._id}
                    onClick={() => handleAddToCart(item)}
                    style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                  >
                    <ShoppingCart size={15} />
                    {isOutOfStock ? 'Out of Stock' : addingId === item._id ? 'Adding...' : 'Add to Cart'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}