import { useEffect, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import axios from 'axios';
import { Clock, Search, Plus, TrendingDown, TrendingUp, CheckCircle2, MapPin, Package, Scale } from 'lucide-react';

const API_BASE = '/api/v1/market';

function getStoredUser() {
  try { return JSON.parse(localStorage.getItem('shashyaSetuUser') || 'null'); }
  catch { return null; }
}

const cropPhoto = (cropName = '') => {
  const name = cropName.toLowerCase();
  if (name.includes('tomato')) return 'https://images.unsplash.com/photo-1546094096-0df4bcaaa337?auto=format&fit=crop&w=900&q=85';
  if (name.includes('potato')) return 'https://images.unsplash.com/photo-1518977676601-b53f82aba655?auto=format&fit=crop&w=900&q=85';
  if (name.includes('onion')) return 'https://images.unsplash.com/photo-1508747703725-719777637510?auto=format&fit=crop&w=900&q=85';
  if (name.includes('rice') || name.includes('paddy') || name.includes('miniket')) return 'https://images.unsplash.com/photo-1586201375761-83865001e31c?auto=format&fit=crop&w=900&q=85';
  return 'https://images.unsplash.com/photo-1499529112087-3cb3b73a6e89?auto=format&fit=crop&w=900&q=85';
};

function AddRetail({item}){
  const [error,warn]=useState('');
  const [busy,setBusy]=useState(false);
  const max=['SPLIT','RETAIL'].includes(item.market_channel)?Math.min(item.available_kg,item.retail_qty_kg):item.available_kg;
  const sellable=item.market_channel!=='REJECTED' && max>=0.1;
  if(!sellable) return <div className="retail-add retail-unavailable"><button type="button" disabled>Add to cart</button><small>No stock available to buy.</small></div>;
  return <form className="retail-add" onSubmit={async e=>{
    e.preventDefault();setBusy(true);warn('');
    try {
      await axios.post('/api/v1/commerce/cart/items',{listingId:item._id,quantity_kg:Number(e.currentTarget.elements.kg.value)});
      window.location.assign('/cart');
    }catch(err){warn(err.response?.data?.message||'Could not update cart.');setBusy(false);}
  }}>
    <label>kg <input required name="kg" type="number" defaultValue={Math.min(max,1)} min="0.1" step="0.1" max={max}/></label>
    <button disabled={busy}>Add to cart</button>
    {error && <p role="alert">{error}</p>}
  </form>
}
export default function MarketplaceView() {
  const [searchParams] = useSearchParams();
  const currentUser = getStoredUser();
  const isFarmer = currentUser?.role === 'FARMER';
  const [listings, setListings] = useState([]);
  const [benchmarks, setBenchmarks] = useState([]);
  const [meta, setMeta] = useState({ crops: [], hubs: [], farmers: [], districts: [] });
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(searchParams.get('create') === '1' && isFarmer);
  const [showBenchmarks, setShowBenchmarks] = useState(true);

  // Filters
  const [filters, setFilters] = useState({
    channel:'', search: '',
    category: '',
    grade: '',
    district: '',
    sort: 'newest',
  });

  // New listing form state
  const [form, setForm] = useState({
    farmerId: currentUser?._id || currentUser?.id || '',
    cropId: '',
    hubId: '',
    grade: 'A',
    quantity_kg: '',
    asking_price_bdt: '',
    harvest_date: new Date().toISOString().split('T')[0],
  });
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [listingVersion, setListingVersion] = useState(0);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    axios.get(API_BASE + '/meta')
      .then(mRes => {
        const m = mRes.data.data || { crops: [], hubs: [], farmers: [], districts: [] };
        setMeta(m);
        setForm((prev) => ({
          ...prev,
          farmerId: currentUser?._id || currentUser?.id || '',
          cropId: m.crops[0]?._id || '',
          hubId: m.hubs[0]?._id || '',
        }));
      })
      .catch((err) => console.error('Failed to load market metadata:', err));
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let timer;
    async function refresh() {
      try {
        const result = await axios.get(API_BASE + '/listings', { params: filters, signal: controller.signal });
        if (!controller.signal.aborted) {
          setListings(result.data.data.filter(l=>!filters.channel || l.market_channel===filters.channel || l.market_channel==='SPLIT'));
          setBenchmarks(result.data.benchmarks);
          setLoadError('');
        }
      } catch {
        if (!controller.signal.aborted) setLoadError('Could not check marketplace availability. Reconnecting…');
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          timer = setTimeout(refresh, 3000);
        }
      }
    }
    timer = setTimeout(refresh, 200);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [filters, listingVersion]);

  // Live benchmark preview for the selected crop + grade in the creation form
  const activeFormBenchmark = benchmarks.find(
    (b) => b.crop?._id === form.cropId && b.grade === form.grade
  );

  const handleCreateListing = async (e) => {
    e.preventDefault();
    setFormError('');
    setSubmitting(true);
    try {
      if (!isFarmer || !currentUser?.token) throw new Error('Please log in with a farmer account to publish a crop listing.');
      await axios.post(`${API_BASE}/listings`, form, { headers: { Authorization: `Bearer ${currentUser.token}` } });
      setShowForm(false);
      setForm((prev) => ({ ...prev, quantity_kg: '', asking_price_bdt: '' }));
      setListingVersion(version => version + 1);
    } catch (err) {
      setFormError(err.response?.data?.message || 'Could not create listing.');
    } finally {
      setSubmitting(false);
    }
  };

  const renderFairnessBadge = (bm) => {
    if (!bm || bm.fairness_tag === 'NO_BENCHMARK') {
      return <span className="badge badge-neutral">No hub benchmark yet</span>;
    }
    if (bm.fairness_tag === 'BELOW_BENCHMARK') {
      return (
        <span className="badge badge-good">
          <TrendingDown size={14} /> {Math.abs(bm.diff_pct)}% below benchmark
        </span>
      );
    }
    if (bm.fairness_tag === 'ABOVE_BENCHMARK') {
      return (
        <span className="badge badge-warn">
          <TrendingUp size={14} /> +{bm.diff_pct}% above benchmark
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
      <div className="section-header">
        <div>
          <h1 className="page-title">Harvest Marketplace</h1>
          <p className="page-subtitle">
            Find and reserve expected harvests from verified farmers.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
          {currentUser?.role === 'BUYER' && <Link className="btn btn-primary" to="/cart">View Cart &amp; Checkout</Link>}
          <button className="btn btn-outline" onClick={() => setShowBenchmarks((v) => !v)}>
            <Scale size={16} /> {showBenchmarks ? 'Hide Benchmarks' : 'Show Benchmarks'}
          </button>
          {isFarmer && <button className="btn btn-primary" onClick={() => setShowForm((v) => !v)}>
            <Plus size={16} /> {showForm ? 'Close Form' : 'Post Crop Listing'}
          </button>}
        </div>
      </div>

      {/* Verified DAM Benchmark Ticker */}
      {showBenchmarks && !loading && !loadError && (
        <div className="card" style={{ marginBottom: '1.25rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
            <strong style={{ fontSize: '0.95rem' }}>Market price benchmarks (BDT / kg)</strong>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Published by the hub manager</span>
          </div>
          {benchmarks.length === 0 && <p>No benchmark prices have been published yet.</p>}
          <div className="benchmark-strip">
            {benchmarks.map((b) => (
              <div key={b._id} className="benchmark-chip">
                <div className="benchmark-crop">
                  {b.crop?.name} <span className="grade-pill">Grade {b.grade}</span>
                </div>
                <small>{b.source}</small>
                <div className="benchmark-price">BDT {b.benchmark_price_bdt.toFixed(2)} / kg</div>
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
            <div className="form-field">
              <span>Listing as</span>
              <div className="guidance-box">{currentUser?.name || 'Farmer account'} · {currentUser?.district || 'District not set'}<br/><small>Identity is verified from your login session.</small></div>
            </div>

            <label className="form-field">
              <span>Crop</span>
              <select value={form.cropId} onChange={(e) => setForm({ ...form, cropId: e.target.value })} required>
                {meta.crops.map((c) => (
                  <option key={c._id} value={c._id}>{c.name}</option>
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
                placeholder="e.g. 500"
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

          {/* Live DAM Benchmark Guidance */}
          <div className="guidance-box">
            {activeFormBenchmark ? (
              <span>
                Hub benchmark for{' '}
                <strong>{activeFormBenchmark.crop?.name} (Grade {activeFormBenchmark.grade})</strong> is{' '}
                <strong>BDT {activeFormBenchmark.benchmark_price_bdt.toFixed(2)}/kg</strong>.
              </span>
            ) : (
              <span>No hub benchmark published yet for this crop and grade combination.</span>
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
            placeholder="Search crops, locations, or farmers..."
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

      <label>Market channel <select style={{padding:8,marginBottom:16}} value={filters.channel} onChange={e=>setFilters({...filters,channel:e.target.value})}>
        <option value="">All listings</option><option value="RETAIL">Retail</option><option value="WHOLESALE">Wholesale auction</option>
      </select></label>
      {/* Listings Grid */}
      {loading ? (
        <div className="card" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>Loading marketplace listings...</div>
      ) : loadError ? (
        <p className="alert-error" role="status">{loadError}</p>
      ) : listings.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
          No crop listings match your current filters.
        </div>
      ) : (
        <div className="listings-grid">
          {listings.map((item) => (
            <div key={item._id} className="card listing-card">
              <div className="crop-photo-wrap">
                <img className="crop-photo" src={cropPhoto(item.crop?.name)} alt={`${item.crop?.name || 'Crop'} photo`} loading="lazy" onError={(event) => { event.currentTarget.style.display = 'none'; }} />
                <span className="crop-photo-label">{item.crop?.name || 'Fresh crop'}</span>
              </div>
              <div className="listing-top">
                <div>
                  <span className="listing-id">{item.listing_id} • {item.crop?.category}</span>
                  <h3 className="listing-title">
                    {item.crop?.name}
                  </h3>
                </div>
                <span className="grade-badge">Advertised grade {item.grade}</span>
              </div>

              <small>{item.market_channel==='SPLIT'?'Split · '+Math.min(item.available_kg,item.retail_qty_kg)+' kg retail':item.market_channel==='RETAIL'?'Retail':'Wholesale auction'}</small>
              <div className="price-row">
                <div>
                  <div className="asking-price">BDT {item.asking_price_bdt.toFixed(2)} <span>/ {item.crop?.unit || 'kg'}</span></div>
                  <div className="benchmark-sub">
                    {item.benchmark?.benchmark_price_bdt
                      ? `Hub benchmark: BDT ${item.benchmark.benchmark_price_bdt.toFixed(2)}/kg`
                      : 'Hub benchmark pending'}
                  </div>
                </div>
                {renderFairnessBadge(item.benchmark)}
              </div>

              <div className="listing-meta">
                <div><Package size={15} /> Available: <strong>{item.available_kg.toLocaleString()} kg</strong> (of {item.quantity_kg.toLocaleString()} kg)</div>
                <div><MapPin size={15} /> Hub: <strong>{item.hub?.name}</strong> ({item.hub?.district})</div>
                <div style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                  Farmer: {item.farmer?.name} ({item.farmer?.district}) • Harvested {new Date(item.harvest_date).toLocaleDateString()}
                </div>
              </div>
              {currentUser?.role==='BUYER' && <AddRetail item={item}/>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}