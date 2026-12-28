import { useEffect, useMemo, useState } from 'react';
import axios from 'axios';

const API = '/api/v1/auctions';

const badgeStyle = (variant) => {
  const palette = {
    green: { bg: '#dcfce7', color: '#166534', border: '#86efac' },
    blue: { bg: '#dbeafe', color: '#1e40af', border: '#93c5fd' },
    amber: { bg: '#fef3c7', color: '#92400e', border: '#fcd34d' },
    red: { bg: '#fee2e2', color: '#991b1b', border: '#fca5a5' },
    purple: { bg: '#f3e8ff', color: '#6b21a8', border: '#d8b4fe' },
    gray: { bg: '#f1f5f9', color: '#334155', border: '#cbd5e1' },
  };
  const c = palette[variant] || palette.gray;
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
};

function statusVariant(code) {
  if (!code) return 'gray';
  if (['MATCHED', 'CLEARED', 'VALIDATED', 'WHOLESALE', 'RETAIL_ACCEPTED', 'DIRECT_HUB_PICKUP'].includes(code)) return 'green';
  if (['RETAIL', 'RETAIL_POOL', 'SPLIT', 'INTER_HUB_TRANSFER'].includes(code)) return 'blue';
  if (['PARTIAL_FILL', 'PENDING', 'UNMATCHED', 'NO_MATCH'].includes(code)) return 'amber';
  if (code.startsWith('REJECTED')) return 'red';
  return 'gray';
}

function getEligibleQtyForChannel(listing, orderType) {
  if (listing.status === 'SOLD_OUT' || listing.market_channel === 'REJECTED') return 0;
  if (orderType === 'RETAIL') {
    return Math.min(listing.available_kg,Number(listing.retail_qty_kg || 0));
  }
  if (!['PENDING', 'PARTIAL_FILL', 'UNMATCHED'].includes(listing.auction_status)) return 0;
  return Math.min(listing.available_kg,Number(listing.wholesale_qty_kg || 0));
}

export default function AuctionEngineView() {
  const account=JSON.parse(localStorage.getItem('shashyaSetuUser'));
  const manager=['HUB_MANAGER','ADMIN'].includes(account.role);
  const [data, setData] = useState({
    configs: [],
    listings: [],
    orders: [],
    audits: [],
    escrowStubs: [],
    references: { crops: [], hubs: [], farmers: [], buyers: [] },
  });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState(null);
  const [activeTab, setActiveTab] = useState('clearing');

  // Clearing controls
  const [deliveryWindow, setDeliveryWindow] = useState('WINDOW-2026-W1');
  const [clearingRule, setClearingRule] = useState('MIDPOINT');
  const [outcomeFilter, setOutcomeFilter] = useState('ALL');

  // Farmer listing auto-route form (hub_id = Origin / Drop-off Hub)
  const [offerForm, setOfferForm] = useState({
    farmer_id: '',
    crop_id: '',
    hub_id: '',
    grade: 'A',
    quantity_kg: 800,
    asking_price_bdt: 70,
    delivery_window: 'WINDOW-2026-W1',
  });

  // Buyer order gatekeeper form (hub_id = Destination / Receiving Hub)
  const [orderForm, setOrderForm] = useState({
    buyer_id: '',
    crop_id: '',
    hub_id: '',
    preferred_origin_hub_id: 'ANY',
    grade: 'A',
    order_type: 'WHOLESALE',
    quantity_kg: 600,
    bid_price_bdt: 75,
    delivery_window: 'WINDOW-2026-W1',
  });

  // Collar config editor form
  const [cfgForm, setCfgForm] = useState({
    crop_id: '',
    grade: 'ALL',
    wholesale_threshold_kg: 500,
    retail_max_cap_kg: 200,
    allow_split_routing: false,
    retail_split_ratio_pct: 0,
    p_ref_bdt: 72,
    alpha_pct: 10,
    beta_pct: 10,
    clearing_rule: 'MIDPOINT',
    enforce_hub_capacity: true,
  });

  const loadOverview = async () => {
    try {
      const res = await axios.get(`${API}/overview`);
      setData(res.data);

      const refs = res.data.references || {};
      const defaultCropId = refs.crops?.[0]?.crop_id || '';
      const defaultHubId = refs.hubs?.[0]?.hub_id || '';

      setOfferForm((prev) => ({
        ...prev,
        farmer_id: account.role==='FARMER'?account.user_id:prev.farmer_id || refs.farmers?.[0]?.user_id || '',
        crop_id: prev.crop_id || defaultCropId,
        hub_id: prev.hub_id || defaultHubId,
      }));
      setOrderForm((prev) => ({
        ...prev,
        buyer_id: account.role==='BUYER'?account.user_id:prev.buyer_id || refs.buyers?.[0]?.user_id || '',
        crop_id: prev.crop_id || defaultCropId,
        hub_id: prev.hub_id || defaultHubId,
      }));
      setCfgForm((prev) => ({
        ...prev,
        crop_id: prev.crop_id || defaultCropId,
      }));
    } catch (err) {
      setBanner({
        type: 'error',
        text: err.response?.data?.message || 'Failed to load Module 2 auction telemetry.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const activeAudit = data.audits?.[0] || null;

  const kpis = useMemo(() => {
    const wholesaleSupply = data.listings
      .filter((l) => l.status !== 'SOLD_OUT' && l.market_channel !== 'REJECTED')
      .reduce((acc, l) => acc + Number(l.wholesale_qty_kg || 0), 0);

    const wholesaleDemand = data.orders
      .filter((o) => o.order_type === 'WHOLESALE' && ['VALIDATED', 'PARTIAL_FILL', 'UNMATCHED'].includes(o.status))
      .reduce((acc, o) => acc + Number(o.remaining_kg || 0), 0);

    const rejectedCount =
      data.listings.filter((l) => l.market_channel === 'REJECTED').length +
      data.orders.filter((o) => String(o.status).startsWith('REJECTED')).length;

    return {
      wholesaleSupply,
      wholesaleDemand,
      rejectedCount,
      latestAudit: activeAudit,
    };
  }, [data, activeAudit]);

  const filteredOutcomes = useMemo(() => {
    if (!activeAudit?.order_outcomes) return [];
    if (outcomeFilter === 'ALL') return activeAudit.order_outcomes;
    return activeAudit.order_outcomes.filter((o) => o.outcome_status === outcomeFilter);
  }, [activeAudit, outcomeFilter]);

  // All open wholesale supply pools grouped by Origin Hub
  const openWholesalePools = useMemo(() => {
    const map = new Map();
    for (const l of data.listings) {
      const qty = getEligibleQtyForChannel(l, 'WHOLESALE');
      if (qty <= 0 || !l.crop || !l.hub) continue;
      const key = `${l.crop.crop_id}::${l.grade}::${l.delivery_window}::${l.hub.hub_id}`;
      if (!map.has(key)) {
        map.set(key, {
          key,
          crop_id: l.crop.crop_id,
          crop_name: l.crop.name,
          grade: l.grade,
          delivery_window: l.delivery_window || 'WINDOW-2026-W1',
          hub_id: l.hub.hub_id,
          hub_name: l.hub.name,
          hub_district: l.hub.district,
          total_kg: 0,
          offer_count: 0,
          min_ask: l.asking_price_bdt,
          max_ask: l.asking_price_bdt,
        });
      }
      const p = map.get(key);
      p.total_kg = Number((p.total_kg + qty).toFixed(2));
      p.offer_count += 1;
      p.min_ask = Math.min(p.min_ask, l.asking_price_bdt);
      p.max_ask = Math.max(p.max_ask, l.asking_price_bdt);
    }
    return Array.from(map.values()).sort((a, b) => b.total_kg - a.total_kg);
  }, [data.listings]);

  // Origin hub stock breakdown for the buyer's selected crop + grade + window
  const originHubStock = useMemo(() => {
    return data.references.hubs.map((h) => {
      let availableKg = 0;
      for (const l of data.listings) {
        if (
          l.crop?.crop_id === orderForm.crop_id &&
          l.grade === orderForm.grade &&
          (l.delivery_window || 'WINDOW-2026-W1') === orderForm.delivery_window &&
          l.hub?.hub_id === h.hub_id
        ) {
          availableKg += getEligibleQtyForChannel(l, orderForm.order_type);
        }
      }
      return { ...h, availableKg: Number(availableKg.toFixed(2)) };
    });
  }, [
    data.references.hubs,
    data.listings,
    orderForm.crop_id,
    orderForm.grade,
    orderForm.delivery_window,
    orderForm.order_type,
  ]);

  const totalFeasibleSupplyForOrder = useMemo(() => {
    if (orderForm.preferred_origin_hub_id === 'ANY') {
      return originHubStock.reduce((acc, h) => acc + h.availableKg, 0);
    }
    return originHubStock.find((h) => h.hub_id === orderForm.preferred_origin_hub_id)?.availableKg || 0;
  }, [originHubStock, orderForm.preferred_origin_hub_id]);

  const activeOrderConfig = useMemo(() => {
    return (
      data.configs.find((c) => c.crop?.crop_id === orderForm.crop_id && c.grade === orderForm.grade) ||
      data.configs.find((c) => c.crop?.crop_id === orderForm.crop_id && c.grade === 'ALL') ||
      null
    );
  }, [data.configs, orderForm.crop_id, orderForm.grade]);

  const applyPoolToBuyerForm = (pool) => {
    const cfg =
      data.configs.find((c) => c.crop?.crop_id === pool.crop_id && c.grade === pool.grade) ||
      data.configs.find((c) => c.crop?.crop_id === pool.crop_id && c.grade === 'ALL');

    setOrderForm((prev) => ({
      ...prev,
      order_type: 'WHOLESALE',
      crop_id: pool.crop_id,
      grade: pool.grade,
      preferred_origin_hub_id: pool.hub_id,
      delivery_window: pool.delivery_window,
      quantity_kg: cfg ? Math.max(cfg.wholesale_threshold_kg, Math.min(pool.total_kg, cfg.wholesale_threshold_kg)) : prev.quantity_kg,
      bid_price_bdt: Number((pool.min_ask + 2).toFixed(2)),
    }));
  };

  const handleRunClearing = async () => {
    setBusy(true);
    setBanner(null);
    try {
      const res = await axios.post(`${API}/clear`, {
        delivery_window: deliveryWindow,
        clearing_rule: clearingRule,
        dry_run: false,
      });
      setBanner({ type: 'success', text: res.data.message });
      await loadOverview();
      setActiveTab('clearing');
    } catch (err) {
      setBanner({
        type: 'error',
        text: err.response?.data?.message || 'Auction clearing failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleOfferSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setBanner(null);
    try {
      const res = await axios.post(`${API}/listings`, {
        ...offerForm,
        quantity_kg: Number(offerForm.quantity_kg),
        asking_price_bdt: Number(offerForm.asking_price_bdt),
      });
      setBanner({
        type: res.data.routing?.valid ? 'success' : 'warn',
        text: res.data.message,
      });
      await loadOverview();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err.response?.data?.message || 'Failed to submit farmer offer.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleOrderSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setBanner(null);
    try {
      const res = await axios.post(`${API}/orders`, {
        ...orderForm,
        quantity_kg: Number(orderForm.quantity_kg),
        bid_price_bdt: Number(orderForm.bid_price_bdt),
      });
      setBanner({
        type: res.data.validation?.valid ? 'success' : 'warn',
        text: res.data.message,
      });
      await loadOverview();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err.response?.data?.message || 'Failed to submit buyer order.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleConfigSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setBanner(null);
    try {
      const res = await axios.post(`${API}/configs`, {
        ...cfgForm,
        wholesale_threshold_kg: Number(cfgForm.wholesale_threshold_kg),
        retail_max_cap_kg: cfgForm.retail_max_cap_kg === '' ? null : Number(cfgForm.retail_max_cap_kg),
        retail_split_ratio_pct: Number(cfgForm.retail_split_ratio_pct || 0),
        p_ref_bdt: Number(cfgForm.p_ref_bdt),
        alpha_pct: Number(cfgForm.alpha_pct),
        beta_pct: Number(cfgForm.beta_pct),
      });
      setBanner({ type: 'success', text: res.data.message });
      await loadOverview();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err.response?.data?.message || 'Failed to save collar configuration.',
      });
    } finally {
      setBusy(false);
    }
  };

  const selectConfigForEdit = (cfg) => {
    setCfgForm({
      crop_id: cfg.crop?.crop_id || '',
      grade: cfg.grade,
      wholesale_threshold_kg: cfg.wholesale_threshold_kg,
      retail_max_cap_kg: cfg.retail_max_cap_kg ?? '',
      allow_split_routing: Boolean(cfg.allow_split_routing),
      retail_split_ratio_pct: cfg.retail_split_ratio_pct ?? 0,
      p_ref_bdt: cfg.p_ref_bdt,
      alpha_pct: cfg.alpha_pct,
      beta_pct: cfg.beta_pct,
      clearing_rule: cfg.clearing_rule,
      enforce_hub_capacity: cfg.enforce_hub_capacity !== false,
    });
  };

  if (loading) {
    return (
      <div className="card">
        <p>Loading Double-Auction Clearing Engine &amp; Collar Telemetry...</p>
      </div>
    );
  }

  const computedPreviewFMax = (Number(cfgForm.p_ref_bdt || 0) * (1 + Number(cfgForm.alpha_pct || 0) / 100)).toFixed(2);
  const computedPreviewBMin = (Number(cfgForm.p_ref_bdt || 0) * (1 - Number(cfgForm.beta_pct || 0) / 100)).toFixed(2);
  const selectedDestHub = data.references.hubs.find((h) => h.hub_id === orderForm.hub_id);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Header & Clearing Control Bar */}
      <div
        className="card"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '1rem',
        }}
      >
        <div>
          <span style={badgeStyle('purple')}>MODULE 2 • PURE DOUBLE-AUCTION ENGINE</span>
          <h2 style={{ margin: '0.35rem 0 0' }}>
            Dual-Market Routing, Price Collars &amp; Uniform Clearing Engine
          </h2>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.6rem' }}>
          <select
            value={deliveryWindow}
            onChange={(e) => setDeliveryWindow(e.target.value)}
            style={inputStyle}
            title="Delivery / Pickup Window"
          >
            <option value="WINDOW-2026-W1">WINDOW-2026-W1</option>
            <option value="WINDOW-2026-W2">WINDOW-2026-W2</option>
            <option value="ALL">ALL WINDOWS</option>
          </select>

          <select
            value={clearingRule}
            onChange={(e) => setClearingRule(e.target.value)}
            style={inputStyle}
            title="Uniform Clearing Price Rule"
          >
            <option value="MIDPOINT">Rule: Midpoint P*</option>
            <option value="FARMER_FAVOR">Rule: Farmer Favor (Max P*)</option>
            <option value="BUYER_FAVOR">Rule: Buyer Favor (Min P*)</option>
          </select>

          <button
            type="button"
            disabled={busy||!manager}
            onClick={handleRunClearing}
            style={primaryBtnStyle}
          >
            {busy ? 'Clearing...' : manager?'Execute Clearing Batch':'Hub clears approved lots'}
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          style={{
            padding: '0.85rem 1rem',
            borderRadius: '8px',
            fontWeight: 500,
            backgroundColor:
              banner.type === 'error'
                ? '#fee2e2'
                : banner.type === 'warn'
                ? '#fef3c7'
                : banner.type === 'info'
                ? '#dbeafe'
                : '#dcfce7',
            color:
              banner.type === 'error'
                ? '#991b1b'
                : banner.type === 'warn'
                ? '#92400e'
                : banner.type === 'info'
                ? '#1e40af'
                : '#166534',
            border: '1px solid currentColor',
          }}
        >
          {banner.text}
        </div>
      )}

      {/* KPI Strip */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: '1rem',
        }}
      >
        <div className="card">
          <div style={kpiLabelStyle}>Open Wholesale Supply</div>
          <div style={kpiValStyle}>{kpis.wholesaleSupply.toLocaleString()} kg</div>
        </div>
        <div className="card">
          <div style={kpiLabelStyle}>Open Wholesale Demand</div>
          <div style={kpiValStyle}>{kpis.wholesaleDemand.toLocaleString()} kg</div>
        </div>
        <div className="card">
          <div style={kpiLabelStyle}>Last Batch Cleared</div>
          <div style={kpiValStyle}>
            {kpis.latestAudit ? `${kpis.latestAudit.summary?.total_cleared_kg || 0} kg` : '0 kg'}
          </div>
        </div>
        <div className="card">
          <div style={kpiLabelStyle}>Gatekeeper Rejections</div>
          <div style={kpiValStyle}>{kpis.rejectedCount}</div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
        {[
          { id: 'clearing', label: `1. Clearing Results & Audit (${activeAudit?.order_outcomes?.length || 0})` },
          { id: 'offers', label: `2. Farmer Auto-Routing (${data.listings.length})` },
          { id: 'orders', label: `3. Buyer Bids & Lot Gatekeeper (${data.orders.length})` },
          { id: 'configs', label: `4. Per-Crop Collar Configs (${data.configs.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            style={{
              padding: '0.6rem 1rem',
              borderRadius: '8px',
              border: activeTab === t.id ? '2px solid #15803d' : '1px solid #cbd5e1',
              backgroundColor: activeTab === t.id ? '#15803d' : '#ffffff',
              color: activeTab === t.id ? '#ffffff' : '#1e293b',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: CLEARING RESULTS & AUDIT LOG */}
      {activeTab === 'clearing' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {!activeAudit ? (
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Ready to Clear Auction Pools</h3>
              <p style={{ color: '#475569' }}>
                Click <strong>Execute Clearing Batch</strong> to match compatible farmer origin hubs
                and buyer destination hubs at a Uniform Clearing Price (P*).
              </p>
            </div>
          ) : (
            <>
              {/* Pool / Corridor Summaries */}
              <div className="card" style={{ overflowX: 'auto' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                  <h3 style={{ margin: 0 }}>
                    Route Corridor Clearing Summary ({activeAudit.batch_id})
                  </h3>
                </div>

                <table style={tableStyle}>
                  <thead>
                    <tr>
                      <th style={thStyle}>Crop • Grade • Window</th>
                      <th style={thStyle}>Origin Hub → Destination Hub</th>
                      <th style={thStyle}>Collar [B_min / P_ref / F_max]</th>
                      <th style={thStyle}>Uniform P*</th>
                      <th style={thStyle}>Cleared Kg</th>
                      <th style={thStyle}>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeAudit.pool_summaries?.length === 0 ? (
                      <tr>
                        <td colSpan={6} style={tdStyle}>
                          No wholesale compatibility pools formed for this window.
                        </td>
                      </tr>
                    ) : (
                      activeAudit.pool_summaries?.map((p) => (
                        <tr key={p.pool_key}>
                          <td style={tdStyle}>
                            <strong>{p.crop_name}</strong> (Grade {p.grade})
                            <div style={{ fontSize: '0.8rem', color: '#64748b' }}>{p.delivery_window}</div>
                          </td>
                          <td style={tdStyle}>
                            <div>
                              <strong>{p.origin_hub_name}</strong> → <strong>{p.destination_hub_name}</strong>
                            </div>
                            <span style={badgeStyle(statusVariant(p.route_type))}>{p.route_type}</span>
                          </td>
                          <td style={tdStyle}>
                            BDT {p.b_min_bdt} / <strong>BDT {p.p_ref_bdt}</strong> / BDT {p.f_max_bdt}
                          </td>
                          <td style={tdStyle}>
                            {p.clearing_price_bdt != null ? (
                              <strong style={{ color: '#15803d', fontSize: '1rem' }}>
                                BDT {p.clearing_price_bdt}/kg
                              </strong>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td style={tdStyle}>{p.cleared_volume_kg} kg</td>
                          <td style={tdStyle}>
                            <span style={badgeStyle(statusVariant(p.status))}>{p.status}</span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Matched Trades & Module 3 Escrow/Pickup Handoff */}
              <div className="card" style={{ overflowX: 'auto' }}>
                <h3 style={{ marginTop: 0 }}>Settled Double-Auction Trades &amp; Hub Transfer Manifest</h3>
                <table style={tableStyle}>
                  <thead>
                    <tr>
                      <th style={thStyle}>Trade ID</th>
                      <th style={thStyle}>Crop</th>
                      <th style={thStyle}>Origin (Drop-off) → Destination (Pickup)</th>
                      <th style={thStyle}>Farmer Offer (Floor)</th>
                      <th style={thStyle}>Buyer Order (Ceiling)</th>
                      <th style={thStyle}>Matched Qty</th>
                      <th style={thStyle}>Uniform P*</th>
                      <th style={thStyle}>Total Due (Escrow Stub)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeAudit.trades?.length === 0 ? (
                      <tr>
                        <td colSpan={8} style={tdStyle}>
                          No overlapping price matches in this batch.
                        </td>
                      </tr>
                    ) : (
                      activeAudit.trades?.map((t) => (
                        <tr key={t.trade_id}>
                          <td style={tdStyle}>
                            <code>{t.trade_id}</code>
                          </td>
                          <td style={tdStyle}>
                            <strong>{t.crop_name}</strong> (G-{t.grade})
                          </td>
                          <td style={tdStyle}>
                            <div>
                              <strong>{t.origin_hub_name}</strong> → <strong>{t.destination_hub_name}</strong>
                            </div>
                            <span style={badgeStyle(statusVariant(t.route_type))}>{t.route_type}</span>
                          </td>
                          <td style={tdStyle}>
                            {t.farmer_name} (<code>{t.listing_id}</code>)
                            <div style={{ fontSize: '0.8rem', color: '#475569' }}>
                              Floor: BDT {t.farmer_floor_bdt}/kg {t.is_partial_offer ? '• Partial' : ''}
                            </div>
                          </td>
                          <td style={tdStyle}>
                            {t.buyer_name} (<code>{t.order_id}</code>)
                            <div style={{ fontSize: '0.8rem', color: '#475569' }}>
                              Ceiling: BDT {t.buyer_ceiling_bdt}/kg {t.is_partial_bid ? '• Partial' : ''}
                            </div>
                          </td>
                          <td style={tdStyle}>
                            <strong>{t.matched_kg} kg</strong>
                          </td>
                          <td style={tdStyle}>
                            <strong style={{ color: '#15803d' }}>BDT {t.clearing_price_bdt}/kg</strong>
                          </td>
                          <td style={tdStyle}>
                            <strong>BDT {t.total_value_bdt.toLocaleString()}</strong>
                            <div>
                              <span style={badgeStyle('purple')}>ESCROW_STUB (Mod 3.3)</span>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Zero-Silent-Drop Complete Order Outcomes */}
              <div className="card" style={{ overflowX: 'auto' }}>
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '0.75rem',
                    marginBottom: '0.75rem',
                  }}
                >
                  <h3 style={{ margin: 0 }}>
                    Complete Order Outcomes &amp; Reason Codes (Zero Silent Drops)
                  </h3>
                  <select
                    value={outcomeFilter}
                    onChange={(e) => setOutcomeFilter(e.target.value)}
                    style={inputStyle}
                  >
                    <option value="ALL">Filter: All Outcomes ({activeAudit.order_outcomes?.length || 0})</option>
                    <option value="MATCHED">MATCHED</option>
                    <option value="PARTIAL_FILL">PARTIAL_FILL</option>
                    <option value="UNMATCHED">UNMATCHED</option>
                    <option value="REJECTED">REJECTED</option>
                    <option value="RETAIL_ROUTED">RETAIL_ROUTED</option>
                    <option value="RETAIL_ACCEPTED">RETAIL_ACCEPTED</option>
                  </select>
                </div>

                <table style={tableStyle}>
                  <thead>
                    <tr>
                      <th style={thStyle}>Side</th>
                      <th style={thStyle}>Ref ID / Party</th>
                      <th style={thStyle}>Requested / Filled / Unfilled</th>
                      <th style={thStyle}>Limit vs P*</th>
                      <th style={thStyle}>Outcome</th>
                      <th style={thStyle}>Reason Code &amp; Explanation</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredOutcomes.map((o, idx) => (
                      <tr key={`${o.ref_id}-${idx}`}>
                        <td style={tdStyle}>
                          <span style={badgeStyle(o.entity_type === 'FARMER_OFFER' ? 'blue' : 'purple')}>
                            {o.entity_type === 'FARMER_OFFER' ? 'OFFER' : 'BID'}
                          </span>
                        </td>
                        <td style={tdStyle}>
                          <code>{o.ref_id}</code> — <strong>{o.party_name}</strong>
                        </td>
                        <td style={tdStyle}>
                          {o.requested_kg} kg / <strong>{o.filled_kg} kg</strong> / {o.unfilled_kg} kg
                        </td>
                        <td style={tdStyle}>
                          BDT {o.limit_price_bdt} vs{' '}
                          {o.clearing_price_bdt != null ? `BDT ${o.clearing_price_bdt}` : '—'}
                        </td>
                        <td style={tdStyle}>
                          <span style={badgeStyle(statusVariant(o.outcome_status))}>
                            {o.outcome_status}
                          </span>
                        </td>
                        <td style={{ ...tdStyle, maxWidth: '380px', fontSize: '0.84rem' }}>
                          <div>
                            <code>{o.reason_code}</code>
                          </div>
                          <div style={{ color: '#475569' }}>{o.explanation}</div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 2: FARMER LISTING AUTO-ROUTING */}
      {activeTab === 'offers' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <form onSubmit={handleOfferSubmit} className="card">
            <h3 style={{ marginTop: 0 }}>Submit Farmer Harvest Offer (Origin Drop-off Hub)</h3>
            <div style={formGridStyle}>
              <label style={labelStyle}>
                Farmer
                <select
                  disabled={account.role!=='ADMIN'} value={offerForm.farmer_id}
                  onChange={(e) => setOfferForm({ ...offerForm, farmer_id: e.target.value })}
                  style={inputStyle}
                  required
                >
                  {data.references.farmers.map((f) => (
                    <option key={f.user_id} value={f.user_id}>
                      {f.name} ({f.district})
                    </option>
                  ))}
                </select>
              </label>

              <label style={labelStyle}>
                Crop
                <select
                  value={offerForm.crop_id}
                  onChange={(e) => setOfferForm({ ...offerForm, crop_id: e.target.value })}
                  style={inputStyle}
                  required
                >
                  {data.references.crops.map((c) => (
                    <option key={c.crop_id} value={c.crop_id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>

              <label style={labelStyle}>
                Quality Grade
                <select
                  value={offerForm.grade}
                  onChange={(e) => setOfferForm({ ...offerForm, grade: e.target.value })}
                  style={inputStyle}
                >
                  <option value="A">Grade A</option>
                  <option value="B">Grade B</option>
                  <option value="C">Grade C</option>
                </select>
              </label>

              <label style={labelStyle}>
                Origin / Drop-off Hub
                <select
                  value={offerForm.hub_id}
                  onChange={(e) => setOfferForm({ ...offerForm, hub_id: e.target.value })}
                  style={inputStyle}
                  required
                >
                  {data.references.hubs.map((h) => (
                    <option key={h.hub_id} value={h.hub_id}>
                      {h.name} ({h.district})
                    </option>
                  ))}
                </select>
              </label>

              <label style={labelStyle}>
                Delivery Window
                <select
                  value={offerForm.delivery_window}
                  onChange={(e) => setOfferForm({ ...offerForm, delivery_window: e.target.value })}
                  style={inputStyle}
                >
                  <option value="WINDOW-2026-W1">WINDOW-2026-W1</option>
                  <option value="WINDOW-2026-W2">WINDOW-2026-W2</option>
                </select>
              </label>

              <label style={labelStyle}>
                Harvest Quantity (kg)
                <input
                  type="number"
                  min="1"
                  step="any"
                  value={offerForm.quantity_kg}
                  onChange={(e) => setOfferForm({ ...offerForm, quantity_kg: e.target.value })}
                  style={inputStyle}
                  required
                />
              </label>

              <label style={labelStyle}>
                Farmer Floor Price (BDT/kg)
                <input
                  type="number"
                  min="0.1"
                  step="0.01"
                  value={offerForm.asking_price_bdt}
                  onChange={(e) => setOfferForm({ ...offerForm, asking_price_bdt: e.target.value })}
                  style={inputStyle}
                  required
                />
              </label>
            </div>

            <button type="submit" disabled={busy||!['ADMIN','FARMER'].includes(account.role)} style={{ ...primaryBtnStyle, marginTop: '1rem' }}>
              Validate Collar &amp; Route Listing
            </button>
          </form>

          <div className="card" style={{ overflowX: 'auto' }}>
            <h3 style={{ marginTop: 0 }}>Routed Farmer Listings Ledger</h3>
            <table style={tableStyle}>
              <thead>
                <tr>
                  <th style={thStyle}>Listing ID</th>
                  <th style={thStyle}>Farmer / Origin Hub</th>
                  <th style={thStyle}>Crop / Grade</th>
                  <th style={thStyle}>Floor Ask</th>
                  <th style={thStyle}>Channel Allocation</th>
                  <th style={thStyle}>Auction Status</th>
                  <th style={thStyle}>Routing / Collar Explanation</th>
                </tr>
              </thead>
              <tbody>
                {data.listings.map((l) => (
                  <tr key={l.listing_id}>
                    <td style={tdStyle}>
                      <code>{l.listing_id}</code> · {l.hubReview}
                      <div style={{ fontSize: '0.78rem', color: '#64748b' }}>{l.delivery_window}</div>
                    </td>
                    <td style={tdStyle}>
                      <strong>{l.farmer?.name}</strong>
                      <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
                        Origin: {l.hub?.name} ({l.hub?.district})
                      </div>
                    </td>
                    <td style={tdStyle}>
                      {l.crop?.name} (G-{l.grade})
                    </td>
                    <td style={tdStyle}>BDT {l.asking_price_bdt}/kg</td>
                    <td style={tdStyle}>
                      <span style={badgeStyle(statusVariant(l.market_channel))}>{l.market_channel}</span>
                      <div style={{ fontSize: '0.8rem', marginTop: '3px' }}>
                        W: {l.wholesale_qty_kg} kg | R: {l.retail_qty_kg} kg
                      </div>
                    </td>
                    <td style={tdStyle}>
                      <span style={badgeStyle(statusVariant(l.auction_status))}>{l.auction_status}</span>
                      {l.cleared_price_bdt != null && (
                        <div style={{ fontSize: '0.8rem', color: '#15803d', fontWeight: 600 }}>
                          P*: BDT {l.cleared_price_bdt}/kg
                        </div>
                      )}
                    </td>
                    <td style={{ ...tdStyle, maxWidth: '340px', fontSize: '0.84rem' }}>
                      <code>{l.reason_code}</code>
                      <div style={{ color: '#475569' }}>{l.reason_explanation}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: BUYER ORDERS & LOT/COLLAR GATEKEEPER */}
      {activeTab === 'orders' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Available Origin Supply Pools */}
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.65rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <h3 style={{ margin: 0 }}>Available Origin Supply Pools (Click a Pool to Source From It)</h3>
              <span style={{ fontSize: '0.82rem', color: '#64748b' }}>
                Order from any origin hub and receive at your chosen destination hub
              </span>
            </div>

            {openWholesalePools.length === 0 ? (
              <p style={{ margin: 0, color: '#64748b', fontSize: '0.9rem' }}>
                No open wholesale farmer supply pools right now.
              </p>
            ) : (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))',
                  gap: '0.75rem',
                }}
              >
                {openWholesalePools.map((pool) => {
                  const isSelected =
                    orderForm.order_type === 'WHOLESALE' &&
                    orderForm.crop_id === pool.crop_id &&
                    orderForm.grade === pool.grade &&
                    orderForm.preferred_origin_hub_id === pool.hub_id &&
                    orderForm.delivery_window === pool.delivery_window;

                  return (
                    <button
                      key={pool.key}
                      type="button"
                      onClick={() => applyPoolToBuyerForm(pool)}
                      style={{
                        textAlign: 'left',
                        padding: '0.75rem 0.9rem',
                        borderRadius: '8px',
                        border: isSelected ? '2px solid #15803d' : '1px solid #cbd5e1',
                        backgroundColor: isSelected ? '#f0fdf4' : '#f8fafc',
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                        <strong style={{ color: '#0f172a', fontSize: '0.95rem' }}>
                          {pool.crop_name} (G-{pool.grade})
                        </strong>
                        <span style={badgeStyle('green')}>{pool.total_kg.toLocaleString()} kg</span>
                      </div>
                      <div style={{ fontSize: '0.83rem', color: '#334155', marginTop: '0.25rem' }}>
                        Origin Hub: <strong>{pool.hub_name}</strong> ({pool.hub_district})
                      </div>
                      <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: '0.2rem' }}>
                        {pool.delivery_window} • {pool.offer_count} offer(s) • Ask: BDT {pool.min_ask}
                        {pool.max_ask !== pool.min_ask ? `–BDT ${pool.max_ask}` : ''}/kg
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <form onSubmit={handleOrderSubmit} className="card">
            <h3 style={{ marginTop: 0 }}>Submit Buyer Bid / Retail Order (Destination Hub Delivery)</h3>
            <div style={formGridStyle}>
              <label style={labelStyle}>
                Buyer
                <select
                  disabled={account.role!=='ADMIN'} value={orderForm.buyer_id}
                  onChange={(e) => setOrderForm({ ...orderForm, buyer_id: e.target.value })}
                  style={inputStyle}
                  required
                >
                  {data.references.buyers.map((b) => (
                    <option key={b.user_id} value={b.user_id}>
                      {b.name} ({b.district})
                    </option>
                  ))}
                </select>
              </label>

              <label style={labelStyle}>
                Market Channel
                <select
                  value={orderForm.order_type}
                  onChange={(e) => setOrderForm({ ...orderForm, order_type: e.target.value })}
                  style={inputStyle}
                >
                  <option value="WHOLESALE">WHOLESALE (Auction Bid &gt;= MOQ)</option>
                  <option value="RETAIL">RETAIL (Storefront &lt; Threshold)</option>
                </select>
              </label>

              <label style={labelStyle}>
                Crop
                <select
                  value={orderForm.crop_id}
                  onChange={(e) => setOrderForm({ ...orderForm, crop_id: e.target.value })}
                  style={inputStyle}
                  required
                >
                  {data.references.crops.map((c) => (
                    <option key={c.crop_id} value={c.crop_id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>

              <label style={labelStyle}>
                Quality Grade
                <select
                  value={orderForm.grade}
                  onChange={(e) => setOrderForm({ ...orderForm, grade: e.target.value })}
                  style={inputStyle}
                >
                  <option value="A">Grade A</option>
                  <option value="B">Grade B</option>
                  <option value="C">Grade C</option>
                </select>
              </label>

              <label style={labelStyle}>
                Source / Origin Hub
                <select
                  value={orderForm.preferred_origin_hub_id}
                  onChange={(e) =>
                    setOrderForm({ ...orderForm, preferred_origin_hub_id: e.target.value })
                  }
                  style={inputStyle}
                >
                  <option value="ANY">
                    Any Feasible Origin Hub ({originHubStock.reduce((a, b) => a + b.availableKg, 0).toLocaleString()} kg total)
                  </option>
                  {originHubStock.map((h) => (
                    <option key={h.hub_id} value={h.hub_id}>
                      {h.name} ({h.availableKg.toLocaleString()} kg available)
                    </option>
                  ))}
                </select>
              </label>

              <label style={labelStyle}>
                Destination / Receiving Hub
                <select
                  value={orderForm.hub_id}
                  onChange={(e) => setOrderForm({ ...orderForm, hub_id: e.target.value })}
                  style={inputStyle}
                  required
                >
                  {data.references.hubs.map((h) => (
                    <option key={h.hub_id} value={h.hub_id}>
                      {h.name} ({h.district} • Cap: {h.available_capacity_kg} kg)
                    </option>
                  ))}
                </select>
              </label>

              <label style={labelStyle}>
                Delivery Window
                <select
                  value={orderForm.delivery_window}
                  onChange={(e) => setOrderForm({ ...orderForm, delivery_window: e.target.value })}
                  style={inputStyle}
                >
                  <option value="WINDOW-2026-W1">WINDOW-2026-W1</option>
                  <option value="WINDOW-2026-W2">WINDOW-2026-W2</option>
                </select>
              </label>

              <label style={labelStyle}>
                Order Quantity (kg)
                <input
                  type="number"
                  min="1"
                  step="any"
                  value={orderForm.quantity_kg}
                  onChange={(e) => setOrderForm({ ...orderForm, quantity_kg: e.target.value })}
                  style={inputStyle}
                  required
                />
              </label>

              <label style={labelStyle}>
                Max Bid Ceiling (BDT/kg)
                <input
                  type="number"
                  min="0.1"
                  step="0.01"
                  value={orderForm.bid_price_bdt}
                  onChange={(e) => setOrderForm({ ...orderForm, bid_price_bdt: e.target.value })}
                  style={inputStyle}
                  required
                />
              </label>
            </div>

            {/* Live Route & Collar Hint Bar */}
            <div
              style={{
                marginTop: '0.85rem',
                padding: '0.65rem 0.85rem',
                borderRadius: '6px',
                fontSize: '0.84rem',
                backgroundColor: totalFeasibleSupplyForOrder > 0 ? '#f0fdf4' : '#fef3c7',
                color: totalFeasibleSupplyForOrder > 0 ? '#166534' : '#92400e',
                border: '1px solid currentColor',
              }}
            >
              <span>
                <strong>Route Preview:</strong>{' '}
                {orderForm.preferred_origin_hub_id === 'ANY'
                  ? 'Any Feasible Origin Hub'
                  : originHubStock.find((h) => h.hub_id === orderForm.preferred_origin_hub_id)?.name}{' '}
                → <strong>{selectedDestHub?.name}</strong> ({totalFeasibleSupplyForOrder.toLocaleString()} kg
                available)
              </span>
              {activeOrderConfig && (
                <span>
                  {' '}
                  • <strong>Rules:</strong> Min Bid (B_min) BDT {activeOrderConfig.b_min_bdt}/kg •{' '}
                  {orderForm.order_type === 'WHOLESALE'
                    ? `MOQ >= ${activeOrderConfig.wholesale_threshold_kg} kg`
                    : `Retail < ${activeOrderConfig.wholesale_threshold_kg} kg${
                        activeOrderConfig.retail_max_cap_kg
                          ? ` (cap ${activeOrderConfig.retail_max_cap_kg} kg)`
                          : ''
                      }`}
                </span>
              )}
            </div>

            <button type="submit" disabled={busy||!['ADMIN','BUYER'].includes(account.role)} style={{ ...primaryBtnStyle, marginTop: '1rem' }}>
              Validate Lot/Collar &amp; Submit Order
            </button>
          </form>

          <div className="card" style={{ overflowX: 'auto' }}>
            <h3 style={{ marginTop: 0 }}>Buyer Orders &amp; Gatekeeper Audit Table</h3>
            <table style={tableStyle}>
              <thead>
                <tr>
                  <th style={thStyle}>Order ID</th>
                  <th style={thStyle}>Buyer / Type</th>
                  <th style={thStyle}>Crop / Grade</th>
                  <th style={thStyle}>Origin → Destination Hub</th>
                  <th style={thStyle}>Qty (Req / Filled / Rem)</th>
                  <th style={thStyle}>Bid Ceiling</th>
                  <th style={thStyle}>Status</th>
                  <th style={thStyle}>Gatekeeper / Clearing Reason</th>
                </tr>
              </thead>
              <tbody>
                {data.orders.map((o) => (
                  <tr key={o.order_id}>
                    <td style={tdStyle}>
                      <code>{o.order_id}</code>
                      <div style={{ fontSize: '0.78rem', color: '#64748b' }}>{o.delivery_window}</div>
                    </td>
                    <td style={tdStyle}>
                      <strong>{o.buyer?.name}</strong>
                      <div>
                        <span style={badgeStyle(o.order_type === 'WHOLESALE' ? 'green' : 'blue')}>
                          {o.order_type}
                        </span>
                      </div>
                    </td>
                    <td style={tdStyle}>
                      {o.crop?.name} (G-{o.grade})
                    </td>
                    <td style={tdStyle}>
                      <div style={{ fontSize: '0.84rem' }}>
                        From: <strong>{o.preferred_origin_hub?.name || 'Any Feasible Hub'}</strong>
                      </div>
                      <div style={{ fontSize: '0.84rem' }}>
                        To: <strong>{o.hub?.name}</strong>
                      </div>
                    </td>
                    <td style={tdStyle}>
                      {o.quantity_kg} / <strong>{o.filled_kg}</strong> / {o.remaining_kg} kg
                    </td>
                    <td style={tdStyle}>
                      BDT {o.bid_price_bdt}/kg
                      {o.clearing_price_bdt != null && (
                        <div style={{ fontSize: '0.8rem', color: '#15803d', fontWeight: 600 }}>
                          P*: BDT {o.clearing_price_bdt}/kg
                        </div>
                      )}
                    </td>
                    <td style={tdStyle}>
                      <span style={badgeStyle(statusVariant(o.status))}>{o.status}</span>
                    </td>
                    <td style={{ ...tdStyle, maxWidth: '340px', fontSize: '0.84rem' }}>
                      <code>{o.reason_code}</code>
                      <div style={{ color: '#475569' }}>{o.reason_explanation}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: PER-CROP COLLAR & ROUTING CONFIGURATOR */}
      {activeTab === 'configs' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <form onSubmit={handleConfigSubmit} className="card">
            <h3 style={{ marginTop: 0 }}>Configure Per-Crop Thresholds &amp; Price Collars</h3>
            <p style={{ marginTop: 0, color: '#475569', fontSize: '0.9rem' }}>
              Live Preview Collar Band: <strong>B_min = BDT {computedPreviewBMin}/kg</strong> •{' '}
              <strong>P_ref = BDT {Number(cfgForm.p_ref_bdt || 0).toFixed(2)}/kg</strong> •{' '}
              <strong>F_max = BDT {computedPreviewFMax}/kg</strong>
            </p>

            <div style={formGridStyle}>
              <label style={labelStyle}>
                Crop
                <select
                  value={cfgForm.crop_id}
                  onChange={(e) => setCfgForm({ ...cfgForm, crop_id: e.target.value })}
                  style={inputStyle}
                  required
                >
                  {data.references.crops.map((c) => (
                    <option key={c.crop_id} value={c.crop_id}>
                      {c.name} ({c.crop_id})
                    </option>
                  ))}
                </select>
              </label>

              <label style={labelStyle}>
                Grade Scope
                <select
                  value={cfgForm.grade}
                  onChange={(e) => setCfgForm({ ...cfgForm, grade: e.target.value })}
                  style={inputStyle}
                >
                  <option value="ALL">ALL Grades</option>
                  <option value="A">Grade A Only</option>
                  <option value="B">Grade B Only</option>
                  <option value="C">Grade C Only</option>
                </select>
              </label>

              <label style={labelStyle}>
                Wholesale Threshold / MOQ (kg)
                <input
                  type="number"
                  min="1"
                  value={cfgForm.wholesale_threshold_kg}
                  onChange={(e) =>
                    setCfgForm({ ...cfgForm, wholesale_threshold_kg: e.target.value })
                  }
                  style={inputStyle}
                  required
                />
              </label>

              <label style={labelStyle}>
                Retail Max Order Cap (kg, optional)
                <input
                  type="number"
                  min="1"
                  value={cfgForm.retail_max_cap_kg}
                  onChange={(e) => setCfgForm({ ...cfgForm, retail_max_cap_kg: e.target.value })}
                  style={inputStyle}
                />
              </label>

              <label style={labelStyle}>
                Reference Price P_ref (BDT/kg)
                <input
                  type="number"
                  min="0.1"
                  step="0.01"
                  value={cfgForm.p_ref_bdt}
                  onChange={(e) => setCfgForm({ ...cfgForm, p_ref_bdt: e.target.value })}
                  style={inputStyle}
                  required
                />
              </label>

              <label style={labelStyle}>
                Farmer Ceiling Buffer α (%)
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.5"
                  value={cfgForm.alpha_pct}
                  onChange={(e) => setCfgForm({ ...cfgForm, alpha_pct: e.target.value })}
                  style={inputStyle}
                  required
                />
              </label>

              <label style={labelStyle}>
                Buyer Floor Buffer β (%)
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.5"
                  value={cfgForm.beta_pct}
                  onChange={(e) => setCfgForm({ ...cfgForm, beta_pct: e.target.value })}
                  style={inputStyle}
                  required
                />
              </label>

              <label style={labelStyle}>
                Default Clearing Rule
                <select
                  value={cfgForm.clearing_rule}
                  onChange={(e) => setCfgForm({ ...cfgForm, clearing_rule: e.target.value })}
                  style={inputStyle}
                >
                  <option value="MIDPOINT">MIDPOINT</option>
                  <option value="FARMER_FAVOR">FARMER_FAVOR</option>
                  <option value="BUYER_FAVOR">BUYER_FAVOR</option>
                </select>
              </label>

              <label style={labelStyle}>
                Retail Split Ratio (%)
                <input
                  type="number"
                  min="0"
                  max="50"
                  value={cfgForm.retail_split_ratio_pct}
                  onChange={(e) =>
                    setCfgForm({ ...cfgForm, retail_split_ratio_pct: e.target.value })
                  }
                  style={inputStyle}
                />
              </label>
            </div>

            <div style={{ display: 'flex', gap: '1.5rem', marginTop: '0.85rem', flexWrap: 'wrap' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.9rem' }}>
                <input
                  type="checkbox"
                  checked={cfgForm.allow_split_routing}
                  onChange={(e) =>
                    setCfgForm({ ...cfgForm, allow_split_routing: e.target.checked })
                  }
                />
                Enable Split Wholesale/Retail Allocation
              </label>

              <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.9rem' }}>
                <input
                  type="checkbox"
                  checked={cfgForm.enforce_hub_capacity}
                  onChange={(e) =>
                    setCfgForm({ ...cfgForm, enforce_hub_capacity: e.target.checked })
                  }
                />
                Enforce Destination Hub Receiving Capacity
              </label>
            </div>

            <button type="submit" disabled={busy||!['ADMIN','HUB_MANAGER'].includes(account.role)} style={{ ...primaryBtnStyle, marginTop: '1rem' }}>
              Save Collar Configuration &amp; Re-Route Open Listings
            </button>
          </form>

          <div className="card" style={{ overflowX: 'auto' }}>
            <h3 style={{ marginTop: 0 }}>Active Per-Crop Market &amp; Collar Rules</h3>
            <table style={tableStyle}>
              <thead>
                <tr>
                  <th style={thStyle}>Config ID</th>
                  <th style={thStyle}>Crop / Grade</th>
                  <th style={thStyle}>Wholesale Threshold</th>
                  <th style={thStyle}>Retail Cap / Split</th>
                  <th style={thStyle}>B_min (Floor)</th>
                  <th style={thStyle}>P_ref (Benchmark)</th>
                  <th style={thStyle}>F_max (Ceiling)</th>
                  <th style={thStyle}>Action</th>
                </tr>
              </thead>
              <tbody>
                {data.configs.map((c) => (
                  <tr key={c.config_id}>
                    <td style={tdStyle}>
                      <code>{c.config_id}</code>
                    </td>
                    <td style={tdStyle}>
                      <strong>{c.crop?.name}</strong> ({c.grade})
                    </td>
                    <td style={tdStyle}>{c.wholesale_threshold_kg} kg</td>
                    <td style={tdStyle}>
                      Cap: {c.retail_max_cap_kg ?? 'None'} kg
                      <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
                        Split: {c.allow_split_routing ? `${c.retail_split_ratio_pct}% retail` : 'Off'}
                      </div>
                    </td>
                    <td style={tdStyle}>BDT {c.b_min_bdt}/kg (-{c.beta_pct}%)</td>
                    <td style={tdStyle}>
                      <strong>BDT {c.p_ref_bdt}/kg</strong>
                    </td>
                    <td style={tdStyle}>BDT {c.f_max_bdt}/kg (+{c.alpha_pct}%)</td>
                    <td style={tdStyle}>
                      <button
                        type="button"
                        onClick={() => selectConfigForEdit(c)}
                        style={secondaryBtnStyle}
                      >
                        Load into Editor
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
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
  padding: '0.5rem 0.85rem',
  borderRadius: '6px',
  border: '1px solid #cbd5e1',
  backgroundColor: '#f8fafc',
  color: '#0f172a',
  fontWeight: 600,
  cursor: 'pointer',
};

const kpiLabelStyle = {
  fontSize: '0.8rem',
  fontWeight: 600,
  textTransform: 'uppercase',
  color: '#64748b',
};

const kpiValStyle = {
  fontSize: '1.5rem',
  fontWeight: 800,
  color: '#0f172a',
  margin: '0.25rem 0',
};

const formGridStyle = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
  gap: '0.85rem',
};

const labelStyle = {
  display: 'flex',
  flexDirection: 'column',
  gap: '0.3rem',
  fontSize: '0.85rem',
  fontWeight: 600,
  color: '#334155',
};

const tableStyle = {
  width: '100%',
  borderCollapse: 'collapse',
  fontSize: '0.9rem',
};

const thStyle = {
  textAlign: 'left',
  padding: '0.65rem 0.75rem',
  borderBottom: '2px solid #e2e8f0',
  backgroundColor: '#f8fafc',
  color: '#334155',
  fontWeight: 700,
  whiteSpace: 'nowrap',
};

const tdStyle = {
  padding: '0.65rem 0.75rem',
  borderBottom: '1px solid #e2e8f0',
  verticalAlign: 'top',
};