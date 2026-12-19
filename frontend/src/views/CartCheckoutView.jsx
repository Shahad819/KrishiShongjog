import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';

const API = '/api/v1/commerce';
const BUYER_STORAGE_KEY = 'krishi_active_buyer_id';

export default function CartCheckoutView() {
  const [buyers, setBuyers] = useState([]);
  const [hubs, setHubs] = useState([]);
  const [buyerId, setBuyerId] = useState(() => localStorage.getItem(BUYER_STORAGE_KEY) || '');
  const [cart, setCart] = useState({ items: [], item_count: 0, total_kg: 0, subtotal_bdt: 0, estimated_fee_bdt: 0, platform_fee_pct: 2 });
  const [qtyDrafts, setQtyDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState(null);
  const [confirmation, setConfirmation] = useState(null);

  const [checkoutForm, setCheckoutForm] = useState({
    pickupHubId: '',
    delivery_type: 'HUB_PICKUP',
    delivery_address: '',
    contact_phone: '01711223344',
    notes: '',
    payment_method: 'BKASH',
    wallet_number: '01711223344',
    simulate_outcome: 'SUCCESS',
  });

  const loadCart = async (activeBuyer) => {
    if (!activeBuyer) return;
    setLoading(true);
    try {
      const res = await axios.get(`${API}/cart?buyerId=${activeBuyer}`);
      const c = res.data.data;
      setCart(c);
      const drafts = {};
      for (const item of c.items || []) {
        drafts[item.listing] = item.quantity_kg;
      }
      setQtyDrafts(drafts);

      if (!checkoutForm.pickupHubId && c.items?.[0]?.hub?._id) {
        setCheckoutForm((prev) => ({ ...prev, pickupHubId: c.items[0].hub._id }));
      }
    } catch (err) {
      setBanner({ type: 'error', text: err.response?.data?.message || 'Failed to load cart.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    axios
      .get(`${API}/meta`)
      .then((res) => {
        const bList = res.data.data?.buyers || [];
        const hList = res.data.data?.hubs || [];
        setBuyers(bList);
        setHubs(hList);

        const saved = localStorage.getItem(BUYER_STORAGE_KEY);
        const match = bList.find((b) => b._id === saved) || bList[0];
        if (match) {
          setBuyerId(match._id);
          localStorage.setItem(BUYER_STORAGE_KEY, match._id);
          setCheckoutForm((prev) => ({
            ...prev,
            pickupHubId: prev.pickupHubId || hList[0]?._id || '',
            contact_phone: match.phone || prev.contact_phone,
            wallet_number: match.phone || prev.wallet_number,
          }));
        } else {
          setLoading(false);
        }
      })
      .catch(() => {
        setBanner({ type: 'error', text: 'Failed to load checkout metadata.' });
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    if (buyerId) {
      localStorage.setItem(BUYER_STORAGE_KEY, buyerId);
      loadCart(buyerId);
    }
  }, [buyerId]);

  const handleUpdateQty = async (listingId) => {
    const qty = Number(qtyDrafts[listingId]);
    setBusy(true);
    setBanner(null);
    try {
      const res = await axios.patch(`${API}/cart/items/${listingId}`, {
        buyerId,
        quantity_kg: qty,
      });
      setCart(res.data.data);
      setBanner({ type: 'success', text: res.data.message });
    } catch (err) {
      setBanner({ type: 'error', text: err.response?.data?.message || 'Failed to update quantity.' });
      await loadCart(buyerId);
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveItem = async (listingId) => {
    setBusy(true);
    setBanner(null);
    try {
      const res = await axios.delete(`${API}/cart/items/${listingId}?buyerId=${buyerId}`);
      setCart(res.data.data);
      setBanner({ type: 'info', text: 'Item removed from cart.' });
    } catch (err) {
      setBanner({ type: 'error', text: err.response?.data?.message || 'Failed to remove item.' });
    } finally {
      setBusy(false);
    }
  };

  const handleClearCart = async () => {
    setBusy(true);
    setBanner(null);
    try {
      const res = await axios.delete(`${API}/cart?buyerId=${buyerId}`);
      setCart(res.data.data);
      setBanner({ type: 'info', text: 'Cart cleared.' });
    } catch (err) {
      setBanner({ type: 'error', text: err.response?.data?.message || 'Failed to clear cart.' });
    } finally {
      setBusy(false);
    }
  };

  const handleCheckout = async (e) => {
    e.preventDefault();
    setBusy(true);
    setBanner(null);
    setConfirmation(null);
    try {
      const res = await axios.post(`${API}/checkout`, {
        buyerId,
        ...checkoutForm,
      });
      setConfirmation(res.data);
      setBanner({
        type: res.data.status === 'ok' ? 'success' : 'warn',
        text: res.data.message,
      });
      await loadCart(buyerId);
    } catch (err) {
      setBanner({
        type: 'error',
        text: err.response?.data?.message || 'Checkout failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div
        className="card"
        style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}
      >
        <div>
          <h2 style={{ margin: 0 }}>Marketplace Cart &amp; Checkout</h2>
          <p style={{ margin: '0.25rem 0 0', color: '#475569', fontSize: '0.9rem' }}>
            Confirm quantities, hub pickup/delivery details, and simulated bKash/Nagad payment.
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'center' }}>
          <select
            value={buyerId}
            onChange={(e) => setBuyerId(e.target.value)}
            style={inputStyle}
          >
            {buyers.map((b) => (
              <option key={b._id} value={b._id}>
                Buyer: {b.name} ({b.district})
              </option>
            ))}
          </select>
          <Link to="/market" style={secondaryBtnStyle}>← Back to Marketplace</Link>
          <Link to="/financial" style={secondaryBtnStyle}>Payments &amp; Ledger →</Link>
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
          }}
        >
          {banner.text}
        </div>
      )}

      {confirmation && (
        <div
          className="card"
          style={{
            border: confirmation.status === 'ok' ? '2px solid #16a34a' : '2px solid #d97706',
            backgroundColor: confirmation.status === 'ok' ? '#f0fdf4' : '#fffbeb',
          }}
        >
          <h3 style={{ marginTop: 0 }}>
            {confirmation.status === 'ok' ? 'Order Confirmed — Funds Held in Escrow' : 'Order Created — Payment Failed'}
          </h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '0.75rem', fontSize: '0.92rem' }}>
            <div><strong>Order ID:</strong> <code>{confirmation.order?.order_id}</code></div>
            <div><strong>Total:</strong> ৳{Number(confirmation.order?.order_total_bdt || 0).toLocaleString()}</div>
            <div><strong>Payment Status:</strong> {confirmation.order?.payment_status}</div>
            <div><strong>Settlement Status:</strong> {confirmation.order?.settlement_status}</div>
            <div><strong>Transaction:</strong> <code>{confirmation.transaction?.transaction_id}</code></div>
            <div><strong>Provider Ref:</strong> <code>{confirmation.transaction?.provider_ref}</code></div>
          </div>
          <div style={{ marginTop: '0.9rem' }}>
            <Link to="/financial" style={primaryBtnStyle}>
              Manage Payment, Refund &amp; Settlement in Ledger →
            </Link>
          </div>
        </div>
      )}

      {loading ? (
        <div className="card">Loading cart...</div>
      ) : cart.items.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '2rem' }}>
          <h3 style={{ marginTop: 0 }}>Your cart is empty</h3>
          <p style={{ color: '#475569' }}>Add retail crops from the Marketplace to proceed to checkout.</p>
          <Link to="/market" style={primaryBtnStyle}>Browse Retail Marketplace</Link>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.5fr) minmax(300px, 1fr)', gap: '1.25rem', alignItems: 'start' }}>
          {/* Left: Cart Items Table */}
          <div className="card" style={{ overflowX: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
              <h3 style={{ margin: 0 }}>Cart Items ({cart.item_count})</h3>
              <button type="button" disabled={busy} onClick={handleClearCart} style={secondaryBtnStyle}>
                Clear Cart
              </button>
            </div>

            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
              <thead>
                <tr>
                  <th style={thStyle}>Product</th>
                  <th style={thStyle}>Price</th>
                  <th style={thStyle}>Quantity (kg)</th>
                  <th style={thStyle}>Line Total</th>
                  <th style={thStyle}>Action</th>
                </tr>
              </thead>
              <tbody>
                {cart.items.map((item) => (
                  <tr key={item.listing}>
                    <td style={tdStyle}>
                      <strong>{item.crop?.name}</strong> (G-{item.grade})
                      <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
                        {item.listing_id} • {item.hub?.name}
                      </div>
                      <div style={{ fontSize: '0.78rem', color: '#475569' }}>
                        Stock: {item.live_retail_stock_kg} kg
                        {item.retail_cap_kg != null ? ` • Retail cap: ${item.retail_cap_kg} kg` : ''}
                      </div>
                      {item.stock_warning && (
                        <div style={{ fontSize: '0.78rem', color: '#b91c1c', fontWeight: 600 }}>
                          {item.stock_warning}
                        </div>
                      )}
                    </td>
                    <td style={tdStyle}>৳{item.unit_price_bdt.toFixed(2)}/kg</td>
                    <td style={tdStyle}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={qtyDrafts[item.listing] ?? item.quantity_kg}
                          onChange={(e) => setQtyDrafts({ ...qtyDrafts, [item.listing]: e.target.value })}
                          style={{ ...inputStyle, width: '74px' }}
                        />
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleUpdateQty(item.listing)}
                          style={secondaryBtnStyle}
                        >
                          Update
                        </button>
                      </div>
                    </td>
                    <td style={tdStyle}>
                      <strong>৳{item.line_total_bdt.toLocaleString()}</strong>
                    </td>
                    <td style={tdStyle}>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleRemoveItem(item.listing)}
                        style={{ ...secondaryBtnStyle, color: '#b91c1c' }}
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div style={{ marginTop: '1rem', paddingTop: '0.75rem', borderTop: '2px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end', gap: '1.5rem', fontSize: '0.95rem' }}>
              <span>Total Weight: <strong>{cart.total_kg} kg</strong></span>
              <span>Subtotal: <strong>৳{cart.subtotal_bdt.toLocaleString()}</strong></span>
            </div>
          </div>

          {/* Right: Checkout & Mock Payment Form */}
          <form onSubmit={handleCheckout} className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <h3 style={{ margin: 0 }}>Checkout &amp; Mock Payment</h3>

            <label style={labelStyle}>
              Fulfillment Type
              <select
                value={checkoutForm.delivery_type}
                onChange={(e) => setCheckoutForm({ ...checkoutForm, delivery_type: e.target.value })}
                style={inputStyle}
              >
                <option value="HUB_PICKUP">Pickup at Hub</option>
                <option value="HOME_DELIVERY">Home Delivery</option>
              </select>
            </label>

            <label style={labelStyle}>
              {checkoutForm.delivery_type === 'HUB_PICKUP' ? 'Pickup Hub' : 'Dispatch Hub'}
              <select
                value={checkoutForm.pickupHubId}
                onChange={(e) => setCheckoutForm({ ...checkoutForm, pickupHubId: e.target.value })}
                style={inputStyle}
                required
              >
                {hubs.map((h) => (
                  <option key={h._id} value={h._id}>
                    {h.name} ({h.district})
                  </option>
                ))}
              </select>
            </label>

            {checkoutForm.delivery_type === 'HOME_DELIVERY' && (
              <label style={labelStyle}>
                Delivery Address
                <input
                  type="text"
                  placeholder="House, road, area, district..."
                  value={checkoutForm.delivery_address}
                  onChange={(e) => setCheckoutForm({ ...checkoutForm, delivery_address: e.target.value })}
                  style={inputStyle}
                  required
                />
              </label>
            )}

            <label style={labelStyle}>
              Contact Phone
              <input
                type="text"
                value={checkoutForm.contact_phone}
                onChange={(e) => setCheckoutForm({ ...checkoutForm, contact_phone: e.target.value })}
                style={inputStyle}
                required
              />
            </label>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
              <label style={labelStyle}>
                Payment Provider
                <select
                  value={checkoutForm.payment_method}
                  onChange={(e) => setCheckoutForm({ ...checkoutForm, payment_method: e.target.value })}
                  style={inputStyle}
                >
                  <option value="BKASH">bKash (Mock)</option>
                  <option value="NAGAD">Nagad (Mock)</option>
                </select>
              </label>

              <label style={labelStyle}>
                Demo Outcome
                <select
                  value={checkoutForm.simulate_outcome}
                  onChange={(e) => setCheckoutForm({ ...checkoutForm, simulate_outcome: e.target.value })}
                  style={inputStyle}
                >
                  <option value="SUCCESS">Simulate SUCCESS</option>
                  <option value="FAILED">Simulate FAILED</option>
                </select>
              </label>
            </div>

            <label style={labelStyle}>
              Wallet Number (bKash/Nagad)
              <input
                type="text"
                placeholder="01XXXXXXXXX"
                value={checkoutForm.wallet_number}
                onChange={(e) => setCheckoutForm({ ...checkoutForm, wallet_number: e.target.value })}
                style={inputStyle}
                required
              />
            </label>

            <label style={labelStyle}>
              Notes (optional)
              <input
                type="text"
                placeholder="Pickup window note..."
                value={checkoutForm.notes}
                onChange={(e) => setCheckoutForm({ ...checkoutForm, notes: e.target.value })}
                style={inputStyle}
              />
            </label>

            <div style={{ padding: '0.75rem', borderRadius: '6px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', fontSize: '0.88rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.25rem' }}>
                <span>Order Total</span>
                <strong>৳{cart.subtotal_bdt.toLocaleString()}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: '#64748b' }}>
                <span>Platform Fee on Settlement ({cart.platform_fee_pct}%)</span>
                <span>৳{cart.estimated_fee_bdt.toLocaleString()}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '0.25rem', color: '#15803d', fontWeight: 700 }}>
                <span>Est. Farmer Payout</span>
                <span>৳{(cart.subtotal_bdt - cart.estimated_fee_bdt).toLocaleString()}</span>
              </div>
            </div>

            <button type="submit" disabled={busy} style={primaryBtnStyle}>
              {busy ? 'Processing Order...' : `Submit Order & Pay ৳${cart.subtotal_bdt.toLocaleString()}`}
            </button>
          </form>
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
  padding: '0.6rem 1rem',
  borderRadius: '6px',
  border: 'none',
  backgroundColor: '#15803d',
  color: '#ffffff',
  fontWeight: 600,
  cursor: 'pointer',
  textDecoration: 'none',
  textAlign: 'center',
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

const labelStyle = {
  display: 'flex',
  flexDirection: 'column',
  gap: '0.3rem',
  fontSize: '0.85rem',
  fontWeight: 600,
  color: '#334155',
};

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