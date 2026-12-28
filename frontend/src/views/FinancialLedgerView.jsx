import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';

const API = '/api/v1/commerce';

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

function statusColor(status) {
  if (['PAID', 'SETTLED'].includes(status)) return 'green';
  if (['HELD', 'PAYMENT'].includes(status)) return 'blue';
  if (['PENDING', 'PARTIALLY_REFUNDED'].includes(status)) return 'amber';
  if (['FAILED', 'REFUNDED', 'REFUND'].includes(status)) return 'red';
  if (status === 'SETTLEMENT') return 'purple';
  return 'gray';
}

export default function FinancialLedgerView() {
  const [data, setData] = useState({
    kpis: { total_orders: 0, held_escrow_bdt: 0, total_refunded_bdt: 0, total_settled_bdt: 0, platform_fees_bdt: 0 },
    orders: [],
    transactions: [],
    platform_fee_pct: 2,
  });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState(null);

  const [settlementFilter, setSettlementFilter] = useState('');
  const [txTypeFilter, setTxTypeFilter] = useState('');

  // Inline action panels
  const [refundDraft, setRefundDraft] = useState({ orderId: null, amount: '', reason: '' });
  const [retryDraft, setRetryDraft] = useState({ orderId: null, method: 'BKASH', wallet: '', outcome: 'SUCCESS' });

  const loadOverview = async () => {
    try {
      const params = new URLSearchParams();
      if (settlementFilter) params.append('settlement_status', settlementFilter);
      if (txTypeFilter) params.append('tx_type', txTypeFilter);
      const res = await axios.get(`${API}/overview?${params.toString()}`);
      setData(res.data.data);
    } catch (err) {
      setBanner({ type: 'error', text: err.response?.data?.message || 'Failed to load financial overview.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, [settlementFilter, txTypeFilter]);

  const handleRefundSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setBanner(null);
    try {
      const res = await axios.post(`${API}/orders/${refundDraft.orderId}/refund`, {
        amount_bdt: Number(refundDraft.amount),
        reason: refundDraft.reason || 'Buyer refund request',
      });
      setBanner({ type: 'success', text: res.data.message });
      setRefundDraft({ orderId: null, amount: '', reason: '' });
      await loadOverview();
    } catch (err) {
      setBanner({ type: 'error', text: err.response?.data?.message || 'Refund failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleRetrySubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setBanner(null);
    try {
      const res = await axios.post(`${API}/orders/${retryDraft.orderId}/pay`, {
        payment_method: retryDraft.method,
        wallet_number: retryDraft.wallet,
        simulate_outcome: retryDraft.outcome,
      });
      setBanner({ type: res.data.status === 'ok' ? 'success' : 'warn', text: res.data.message });
      setRetryDraft({ orderId: null, method: 'BKASH', wallet: '', outcome: 'SUCCESS' });
      await loadOverview();
    } catch (err) {
      setBanner({ type: 'error', text: err.response?.data?.message || 'Retry payment failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSettle = async (orderId) => {
    setBusy(true);
    setBanner(null);
    try {
      const res = await axios.post(`${API}/orders/${orderId}/settle`);
      setBanner({ type: 'success', text: res.data.message });
      await loadOverview();
    } catch (err) {
      setBanner({ type: 'error', text: err.response?.data?.message || 'Settlement failed.' });
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <div className="card">Loading payments &amp; settlement ledger...</div>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div
        className="card"
        style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}
      >
        <div>
          <h2 style={{ margin: 0 }}>Simplified Payments, Refunds &amp; Settlement Tracker</h2>
          <p style={{ margin: '0.25rem 0 0', color: '#475569', fontSize: '0.9rem' }}>
            Mock bKash/Nagad escrow holds, partial/full refunds, and final farmer payouts (net − {data.platform_fee_pct}% platform fee).
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.6rem' }}>
          <Link to="/market" style={secondaryBtnStyle}>Marketplace</Link>
          <Link to="/receipts" style={primaryBtnStyle}>Handovers &amp; disputes</Link>
        </div>
      </div>

      {banner && (
        <div
          style={{
            padding: '0.85rem 1rem',
            borderRadius: '8px',
            fontWeight: 500,
            backgroundColor: banner.type === 'error' ? '#fee2e2' : banner.type === 'warn' ? '#fef3c7' : '#dcfce7',
            color: banner.type === 'error' ? '#991b1b' : banner.type === 'warn' ? '#92400e' : '#166534',
            border: '1px solid currentColor',
          }}
        >
          {banner.text}
        </div>
      )}

      {/* KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
        <div className="card">
          <div style={kpiLabel}>Total Orders</div>
          <div style={kpiVal}>{data.kpis.total_orders}</div>
        </div>
        <div className="card">
          <div style={kpiLabel}>Escrow Held</div>
          <div style={kpiVal}>৳{data.kpis.held_escrow_bdt.toLocaleString()}</div>
        </div>
        <div className="card">
          <div style={kpiLabel}>Total Refunded</div>
          <div style={kpiVal}>৳{data.kpis.total_refunded_bdt.toLocaleString()}</div>
        </div>
        <div className="card">
          <div style={kpiLabel}>Settled to Farmers</div>
          <div style={kpiVal}>৳{data.kpis.total_settled_bdt.toLocaleString()}</div>
        </div>
        <div className="card">
          <div style={kpiLabel}>Platform Fees Earned</div>
          <div style={kpiVal}>৳{data.kpis.platform_fees_bdt.toLocaleString()}</div>
        </div>
      </div>

      {/* Inline Refund Panel */}
      {refundDraft.orderId && (
        <form onSubmit={handleRefundSubmit} className="card" style={{ border: '2px solid #dc2626', backgroundColor: '#fef2f2' }}>
          <h3 style={{ marginTop: 0 }}>Record Refund for {refundDraft.orderId}</h3>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'end' }}>
            <label style={labelStyle}>
              Refund Amount (BDT)
              <input
                type="number"
                min="0.01"
                step="0.01"
                value={refundDraft.amount}
                onChange={(e) => setRefundDraft({ ...refundDraft, amount: e.target.value })}
                style={inputStyle}
                required
              />
            </label>
            <label style={{ ...labelStyle, flex: 1, minWidth: '220px' }}>
              Reason
              <input
                type="text"
                placeholder="e.g. Damaged produce, partial shortage..."
                value={refundDraft.reason}
                onChange={(e) => setRefundDraft({ ...refundDraft, reason: e.target.value })}
                style={inputStyle}
              />
            </label>
            <button type="submit" disabled={busy} style={{ ...primaryBtnStyle, backgroundColor: '#b91c1c' }}>
              Confirm Refund
            </button>
            <button
              type="button"
              onClick={() => setRefundDraft({ orderId: null, amount: '', reason: '' })}
              style={secondaryBtnStyle}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Inline Retry Payment Panel */}
      {retryDraft.orderId && (
        <form onSubmit={handleRetrySubmit} className="card" style={{ border: '2px solid #d97706', backgroundColor: '#fffbeb' }}>
          <h3 style={{ marginTop: 0 }}>Retry Mock Payment for {retryDraft.orderId}</h3>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'end' }}>
            <label style={labelStyle}>
              Provider
              <select
                value={retryDraft.method}
                onChange={(e) => setRetryDraft({ ...retryDraft, method: e.target.value })}
                style={inputStyle}
              >
                <option value="BKASH">bKash</option>
                <option value="NAGAD">Nagad</option>
              </select>
            </label>
            <label style={labelStyle}>
              Wallet Number
              <input
                type="text"
                value={retryDraft.wallet}
                onChange={(e) => setRetryDraft({ ...retryDraft, wallet: e.target.value })}
                style={inputStyle}
                required
              />
            </label>
            <label style={labelStyle}>
              Demo Outcome
              <select
                value={retryDraft.outcome}
                onChange={(e) => setRetryDraft({ ...retryDraft, outcome: e.target.value })}
                style={inputStyle}
              >
                <option value="SUCCESS">Simulate SUCCESS</option>
                <option value="FAILED">Simulate FAILED</option>
              </select>
            </label>
            <button type="submit" disabled={busy} style={primaryBtnStyle}>
              Process Payment
            </button>
            <button
              type="button"
              onClick={() => setRetryDraft({ orderId: null, method: 'BKASH', wallet: '', outcome: 'SUCCESS' })}
              style={secondaryBtnStyle}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Orders Table */}
      <div className="card" style={{ overflowX: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
          <h3 style={{ margin: 0 }}>Orders &amp; Settlement Tracking</h3>
          <select value={settlementFilter} onChange={(e) => setSettlementFilter(e.target.value)} style={inputStyle}>
            <option value="">All Settlement Statuses</option>
            <option value="PENDING">PENDING</option>
            <option value="HELD">HELD</option>
            <option value="SETTLED">SETTLED</option>
          </select>
        </div>

        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
          <thead>
            <tr>
              <th style={thStyle}>Order ID</th>
              <th style={thStyle}>Buyer / Pickup</th>
              <th style={thStyle}>Items</th>
              <th style={thStyle}>Total / Paid / Refunded</th>
              <th style={thStyle}>Fee / Farmer Payout</th>
              <th style={thStyle}>Payment</th>
              <th style={thStyle}>Settlement</th>
              <th style={thStyle}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {data.orders.length === 0 ? (
              <tr>
                <td colSpan={8} style={tdStyle}>No orders yet. Checkout from the Cart to create one.</td>
              </tr>
            ) : (
              data.orders.map((o) => {
                const refundable = Number((Number(o.paid_amount_bdt || 0) - Number(o.refunded_amount_bdt || 0)).toFixed(2));
                const canRetry = ['UNPAID', 'FAILED'].includes(o.payment_status);
                const canRefundOrSettle = o.settlement_status === 'HELD' && ['PAID', 'PARTIALLY_REFUNDED'].includes(o.payment_status);

                return (
                  <tr key={o.order_id}>
                    <td style={tdStyle}>
                      <code>{o.order_id}</code>
                      <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
                        {new Date(o.createdAt).toLocaleString()}
                      </div>
                    </td>
                    <td style={tdStyle}>
                      <strong>{o.buyer?.name}</strong>
                      <div style={{ fontSize: '0.8rem', color: '#475569' }}>
                        {o.delivery_type === 'HUB_PICKUP' ? `Pickup: ${o.pickup_hub?.name}` : `Deliver: ${o.delivery_address}`}
                      </div>
                    </td>
                    <td style={tdStyle}>
                      {o.items?.map((it, idx) => (
                        <div key={idx}>
                          {it.crop_name} ({it.quantity_kg} kg)
                        </div>
                      ))}
                    </td>
                    <td style={tdStyle}>
                      <div>Total: <strong>৳{o.order_total_bdt.toLocaleString()}</strong></div>
                      <div style={{ fontSize: '0.8rem', color: '#166534' }}>Paid: ৳{o.paid_amount_bdt.toLocaleString()}</div>
                      <div style={{ fontSize: '0.8rem', color: '#991b1b' }}>Refunded: ৳{o.refunded_amount_bdt.toLocaleString()}</div>
                    </td>
                    <td style={tdStyle}>
                      {o.settlement_status === 'SETTLED' ? (
                        <>
                          <div>Fee ({o.platform_fee_pct}%): ৳{o.platform_fee_bdt.toLocaleString()}</div>
                          <strong style={{ color: '#15803d' }}>Payout: ৳{o.farmer_payout_bdt.toLocaleString()}</strong>
                        </>
                      ) : (
                        <span style={{ color: '#64748b' }}>Est. on settle</span>
                      )}
                    </td>
                    <td style={tdStyle}>
                      <span style={badgeStyle(statusColor(o.payment_status))}>{o.payment_status}</span>
                      <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '2px' }}>{o.payment_method}</div>
                    </td>
                    <td style={tdStyle}>
                      <span style={badgeStyle(statusColor(o.settlement_status))}>{o.settlement_status}</span>
                    </td>
                    <td style={tdStyle}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                        {canRetry && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              setRetryDraft({
                                orderId: o.order_id,
                                method: o.payment_method || 'BKASH',
                                wallet: o.contact_phone || '01711223344',
                                outcome: 'SUCCESS',
                              })
                            }
                            style={secondaryBtnStyle}
                          >
                            Retry Payment
                          </button>
                        )}
                        {canRefundOrSettle && (
                          <>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setRefundDraft({ orderId: o.order_id, amount: refundable, reason: '' })}
                              style={{ ...secondaryBtnStyle, color: '#b91c1c' }}
                            >
                              Refund (max ৳{refundable})
                            </button>
                            <button
                              type="button"
                              disabled={busy || !o.deliveredAt || (o.complaint && !o.complaint.resolvedAt)}
                              onClick={() => handleSettle(o.order_id)}
                              style={primaryBtnStyle}
                            >
                              {o.complaint && !o.complaint.resolvedAt ? 'Dispute open' : o.deliveredAt ? 'Settle payout' : 'Awaiting buyer OTP'}
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Unified Transaction Table */}
      <div className="card" style={{ overflowX: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
          <h3 style={{ margin: 0 }}>Transactions Log (PAYMENT • REFUND • SETTLEMENT)</h3>
          <select value={txTypeFilter} onChange={(e) => setTxTypeFilter(e.target.value)} style={inputStyle}>
            <option value="">All Types</option>
            <option value="PAYMENT">PAYMENT</option>
            <option value="REFUND">REFUND</option>
            <option value="SETTLEMENT">SETTLEMENT</option>
          </select>
        </div>

        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
          <thead>
            <tr>
              <th style={thStyle}>TXN ID</th>
              <th style={thStyle}>Order ID</th>
              <th style={thStyle}>Type</th>
              <th style={thStyle}>Status</th>
              <th style={thStyle}>Amount</th>
              <th style={thStyle}>Provider / Ref</th>
              <th style={thStyle}>Notes</th>
              <th style={thStyle}>Time</th>
            </tr>
          </thead>
          <tbody>
            {data.transactions.length === 0 ? (
              <tr>
                <td colSpan={8} style={tdStyle}>No transactions recorded yet.</td>
              </tr>
            ) : (
              data.transactions.map((t) => (
                <tr key={t.transaction_id}>
                  <td style={tdStyle}><code>{t.transaction_id}</code></td>
                  <td style={tdStyle}><code>{t.order_id}</code></td>
                  <td style={tdStyle}><span style={badgeStyle(statusColor(t.type))}>{t.type}</span></td>
                  <td style={tdStyle}><span style={badgeStyle(statusColor(t.status))}>{t.status}</span></td>
                  <td style={tdStyle}><strong>৳{Number(t.amount_bdt).toLocaleString()}</strong></td>
                  <td style={tdStyle}>
                    {t.provider}
                    <div style={{ fontSize: '0.78rem', color: '#64748b' }}><code>{t.provider_ref}</code></div>
                  </td>
                  <td style={{ ...tdStyle, maxWidth: '300px', fontSize: '0.82rem' }}>{t.reason}</td>
                  <td style={{ ...tdStyle, whiteSpace: 'nowrap', fontSize: '0.8rem', color: '#64748b' }}>
                    {new Date(t.createdAt).toLocaleString()}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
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
  padding: '0.45rem 0.85rem',
  borderRadius: '6px',
  border: 'none',
  backgroundColor: '#15803d',
  color: '#ffffff',
  fontWeight: 600,
  cursor: 'pointer',
  textDecoration: 'none',
  fontSize: '0.85rem',
};

const secondaryBtnStyle = {
  padding: '0.45rem 0.8rem',
  borderRadius: '6px',
  border: '1px solid #cbd5e1',
  backgroundColor: '#f8fafc',
  color: '#0f172a',
  fontWeight: 600,
  cursor: 'pointer',
  textDecoration: 'none',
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