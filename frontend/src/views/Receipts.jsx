import { useState, useEffect, useCallback } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import axios from 'axios';
import QRCode from 'qrcode';
import './receipts.css';

const api = '/api/v1/receipts';
const money = (x) =>
  'BDT ' + Number(x).toLocaleString('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const time = (x) => new Date(x).toLocaleString();
const fields = (e) => Object.fromEntries(new FormData(e.currentTarget));
function ReceiptQR({ url }) {
  const [src, set] = useState('');
  useEffect(() => {
    QRCode.toDataURL(url, { width: 200, margin: 4 }).then(set);
  }, [url]);
  return (
    <a href={url}>
      {src && <img width="160" src={src} alt="Open receipt QR" />}
      <small>Open receipt</small>
    </a>
  );
}

function Issue({ sale, save, markets }) {
  const [fee, setFee] = useState(0);
  const [cut, setCut] = useState(0);
  return (
    <form
      className="card"
      onSubmit={(e) => {
        e.preventDefault();
        save('', {
          source: sale.source,
          charges: fee,
          deductions: cut,
          note: fields(e).note,
          market: fields(e).market,
        });
      }}
    >
      <small>
        {sale.source} · {sale.listingId}
      </small>
      <h3>
        {sale.crop} · {sale.farmerName}
      </h3>
      <p>
        {sale.kg} kg × {money(sale.rate)}/kg
      </p>
      <div className="ledger-line">
        <label>
          Deductions (BDT )
          <input
            type="number"
            required
            min="0"
            step=".01"
            defaultValue="0"
            onChange={(e) => setCut(+e.target.value)}
          />
        </label>
        <label>
          Charges (BDT )
          <input
            type="number"
            required
            min="0"
            step=".01"
            defaultValue="0"
            onChange={(e) => setFee(+e.target.value)}
          />
        </label>
      </div>
      <label>
        Fee explanation
        <input
          name="note"
          minLength="3"
          required={!!(fee || cut)}
          placeholder="e.g. transport or handling"
        />
      </label>
      <label>
        Actual Haat (optional)
        <select name="market" style={{ display: 'block', padding: 9, width: '100%' }}>
          <option value="">Outside a Haat / unknown</option>
          {markets.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </label>
      <button>Issue QR receipt · {money(sale.rate * sale.kg - fee - cut)}</button>
    </form>
  );
}
function Evidence({ submit }) {
  const [location, set] = useState({});
  const [error, warn] = useState('');
  async function send(e) {
    e.preventDefault();
    const { description, image } = fields(e);
    if (image.size > 2000000) return warn('Select an image under 2 MB.');
    if (!image.size) return submit({ description, ...location });
    const reader = new FileReader();
    reader.onload = () => submit({ description, photo: reader.result, ...location });
    reader.onerror = () => warn('Could not read the photo.');
    reader.readAsDataURL(image);
  }
  return (
    <details>
      <summary>Report a delivery issue</summary>
      <form onSubmit={send}>
        <label>
          What happened?
          <textarea name="description" required minLength="3" maxLength="800" />
        </label>
        <label>
          Photo (optional, JPEG or PNG up to 2 MB)
          <input type="file" name="image" accept="image/png,image/jpeg" />
        </label>
        <button
          className="secondary"
          type="button"
          onClick={() => {
            if (location.latitude != null) return set({});
            if (!navigator.geolocation)
              return warn('Location needs HTTPS or localhost. You can continue without it.');
            navigator.geolocation.getCurrentPosition(
              ({ coords }) => {
                warn('');
                set({ latitude: coords.latitude, longitude: coords.longitude });
              },
              () => warn('Location unavailable. You can continue without it.'),
            );
          }}
        >
          {location.latitude != null ? 'Remove location' : 'Include my location'}
        </button>
        {error && <p role="alert">{error}</p>} <button>Submit dispute</button>
      </form>
    </details>
  );
}
function Receipt({ row: r, role, save, origin }) {
  const post = (action, data) => save('/' + r._id + '/' + action, data);

  return (
    <article className="card">
      <small>
        {r.source} · {time(r.createdAt)}
      </small>
      <div className="ledger-line">
        <div>
          <h2>{r.crop}</h2>
          <p>
            {r.farmer.name} → {r.buyer.name}
          </p>
          <small>
            {r.listingId} {r.marketName}
          </small>
          <p>
            {r.kg} kg × {money(r.rate)}/kg
          </p>
        </div>
        <ReceiptQR url={(origin || window.location.origin) + '/receipts/' + r._id} />
      </div>
      <dl>
        {[
          ['Gross amount', r.gross],
          ['Deductions', r.deductions],
          ['Charges', r.charges],
          ['Farmer payout', r.payout],
        ].map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{money(v)}</dd>
          </div>
        ))}
      </dl>
      {r.note && <p>{r.note}</p>}
      <h3>Payout · {r.decision}</h3>
      {r.decidedAt && (
        <p>
          {time(r.decidedAt)} {r.reason}
        </p>
      )}
      {role === 'FARMER' && r.decision === 'Pending' && (
        <>
          <button onClick={() => post('decision', { decision: 'Confirmed' })}>Confirm payout</button>
          <details>
            <summary>Dispute payout</summary>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                post('decision', { decision: 'Disputed', reason: fields(e).reason });
              }}
            >
              <label>
                Reason
                <textarea name="reason" required minLength="3" maxLength="800" />
              </label>
              <button>Submit dispute</button>
            </form>
          </details>
        </>
      )}
      {role !== 'FARMER' && <Handover r={r} role={role} save={save} />}
    </article>
  );
}
function Handover({ r, role, save, retail = false }) {
  const hub = ['ADMIN', 'HUB_MANAGER'].includes(role);
  const [code, set] = useState(null);
  const [now, tick] = useState(Date.now());
  const c = r.complaint;
  const received = r.deliveredAt || r.delivery_confirmed_at;
  const open = c && !c.resolvedAt;
  const eligible =
    !retail ||
    (r.settlement_status === 'HELD' && ['PAID', 'PARTIALLY_REFUNDED'].includes(r.payment_status));
  const post = (action, body) => save((retail ? '/retail/' : '/') + r._id + '/' + action, body);
  useEffect(() => {
    if (!r.expires || received || open) return;
    tick(Date.now());
    const timer = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [r.expires, received, open]);
  const seconds = Math.max(0, Math.ceil((new Date(r.expires) - now) / 1000));
  return (
    <div className="handover">
      <h3>
        Delivery ·{' '}
        {open ? 'Disputed' : received ? 'Confirmed' : eligible ? 'Awaiting handover' : 'Unavailable'}
      </h3>
      {received && <p>Received {time(received)}</p>}
      {eligible && !received && !open && (
        <>
          {hub && (
            <button onClick={async () => set(await post('code', {}))}>
              {r.expires ? 'Replace delivery OTP' : 'Generate delivery OTP'}
            </button>
          )}
          {r.expires && (
            <p role="status">
              {r.attempts >= 5 || !seconds ? (
                'Code expired or blocked. Request a new code from the hub.'
              ) : (
                <>
                  {hub && code?.expires === r.expires && (
                    <span>
                      Give the buyer <b>{code.code}</b> at handover.{' '}
                    </span>
                  )}
                  {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')} left · {5 - r.attempts}{' '}
                  attempts
                </>
              )}
            </p>
          )}
          {role === 'BUYER' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                post('deliver', fields(e));
              }}
            >
              <label>
                Six-digit code from the hub
                <input
                  name="code"
                  inputMode="numeric"
                  required
                  pattern="[0-9]{6}"
                  maxLength={6}
                  autoComplete="one-time-code"
                />
              </label>
              <button>Confirm delivery</button>
            </form>
          )}
        </>
      )}
      {role === 'BUYER' && !c && eligible && <Evidence submit={(data) => post('dispute', data)} />}
      {c && (
        <div className="issue">
          <strong>{open ? 'Open dispute' : 'Dispute resolved'}</strong>
          <p>{c.description}</p>
          <small>
            {time(c.recordedAt)} {c.latitude != null && ' · ' + c.latitude + ', ' + c.longitude}
          </small>
          {c.photo && <img src={c.photo} alt="Delivery evidence" style={{ maxWidth: '100%' }} />}
          {open && hub && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                post('resolve', fields(e));
              }}
            >
              <label>
                Review outcome
                <textarea required name="resolution" minLength={3} maxLength={800} />
              </label>
              <button>Resolve dispute</button>
            </form>
          )}
          {!open && (
            <>
              <p>{c.resolution}</p>
              <small>
                {c.reviewer} · {time(c.resolvedAt)}
              </small>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function Freshness({ rows }) {
  const [filter, choose] = useState('All');
  const [hub, setHub] = useState('');
  const visible = rows.filter(
    (r) =>
      (!hub || r.hub === hub) &&
      (filter === 'All' || (filter === 'Locked' ? r.locked : r.status === filter)),
  );
  const alerts = rows.filter((r) => ['Watch', 'Urgent', 'Reinspect'].includes(r.status)).length;
  return (
    <>
      <p role="status">
        {alerts} {alerts === 1 ? 'lot needs' : 'lots need'} attention · Updated every 30 seconds
      </p>
      <p>
        Harvest age is an estimate. Inspect the produce before resale. Suggestions never change agreed
        prices.
      </p>
      <div className="ledger-tools">
        <label>
          Hub{' '}
          <select value={hub} onChange={(e) => setHub(e.target.value)}>
            <option value="">All hubs</option>
            {[...new Set(rows.map((r) => r.hub))].map((h) => (
              <option key={h}>{h}</option>
            ))}
          </select>
        </label>
        <label>
          Show{' '}
          <select value={filter} onChange={(e) => choose(e.target.value)}>
            {['All', 'Watch', 'Urgent', 'Reinspect', 'Locked', 'Upcoming', 'Fresh'].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
        <span>{visible.length} lots</span>
      </div>
      {!visible.length && <p>No matching stock.</p>}
      <div className="ledger-grid">
        {visible.map((r) => (
          <article className="card" key={r.listingId}>
            <small>
              {r.hub} · {r.listingId}
            </small>
            <h2>
              {r.crop} · {r.kg} kg
            </h2>
            <strong className={'risk ' + r.status}>{r.status}</strong>
            <p>
              {r.age < 0
                ? 'Harvest in ' + -r.age + ' days'
                : r.age +
                  (r.age === 1 ? ' day' : ' days') +
                  ' since harvest · ' +
                  r.days +
                  ' day review window'}
            </p>
            <small>
              {r.age >= 0 &&
                (r.left > 0
                  ? r.left + (r.left === 1 ? ' day' : ' days') + ' until review'
                  : 'Review due')}{' '}
              · Grade {r.grade}
            </small>
            <progress value={Math.max(0, r.age)} max={r.days} />
            <p>
              {money(r.rate)}/kg · Hub review {r.review}
            </p>
            {r.status === 'Reinspect' && <b>Hold for a quality check before sale.</b>}
            {r.locked ? (
              <p>Price locked. Keep the agreed price and prioritize dispatch. {r.lockReason}</p>
            ) : r.review !== 'Approved' ? (
              <Link to="/batches">Check hub approval</Link>
            ) : (
              r.discount > 0 && (
                <>
                  <b>
                    Suggested markdown of {r.discount}% to {money(r.suggested)}/kg
                  </b>
                  <p>Potential buyers · {r.buyers.join(', ') || 'No compatible open bids'}</p>
                </>
              )
            )}
          </article>
        ))}
      </div>
    </>
  );
}

export default function Receipts({ fresh = false }) {
  const { id } = useParams();
  const user = JSON.parse(localStorage.getItem('shashyaSetuUser') || 'null');
  const [data, set] = useState(null);
  const [error, warn] = useState('');
  const load = useCallback(async () => {
    try {
      const result = await axios.get(api + (fresh ? '/freshness' : ''));
      set(result.data);
    } catch (e) {
      warn(e.response?.data?.message || 'Cannot load records.');
    }
  }, [fresh]);
  useEffect(() => {
    if (!user?.token) return;
    load();
    if (fresh || !id || user?.role === 'BUYER') {
      const timer = setInterval(load, 30000);
      return () => clearInterval(timer);
    }
  }, [load, user?.token, fresh, id, user?.role]);
  async function save(path, body) {
    warn('');
    try {
      const response = await axios.post(api + path, body);
      await load();
      return response.data;
    } catch (e) {
      warn(e.response?.data?.message || 'Could not save.');
      await load();
    }
  }
  if (!user?.token) return <Navigate replace to={'/login?receipt=' + (id || '')} />;
  const rows = data?.rows?.filter((r) => !id || r._id === id);
  return (
    <section className="ledger" key={String(fresh)}>
      <Link
        to={
          {
            ADMIN: '/admin-dashboard',
            HUB_MANAGER: '/hub-dashboard',
            FARMER: '/farmer-dashboard',
            BUYER: '/buyer-dashboard',
          }[user.role]
        }
      >
        ← Dashboard
      </Link>
      <header>
        <div>
          <small>SHASHYASETU BD · {user.name}</small>
          <h1>{fresh ? 'Freshness monitor' : 'Price receipts & delivery'}</h1>
        </div>
        <button
          className="secondary"
          onClick={() => {
            warn('');
            load();
          }}
        >
          Refresh
        </button>
      </header>
      {error && <p role="alert">{error}</p>}
      {!data && !error && <p>Loading…</p>}
      {fresh && Array.isArray(data) && <Freshness rows={data} />}
      {!fresh && rows && (
        <>
          {!id && data.retail?.length > 0 && (
            <>
              <h2>Retail deliveries</h2>
              <div className="ledger-grid">
                {data.retail.map((r) => (
                  <article className="card" key={r._id}>
                    <small>
                      {r.order_id} · {time(r.createdAt)}
                    </small>
                    <h3>
                      {r.buyer?.name} · {r.delivery_type === 'HUB_PICKUP' ? 'Hub pickup' : 'Home delivery'}
                    </h3>
                    {r.items.map((item) => (
                      <p key={item.listing_id}>
                        {item.crop_name} · {item.quantity_kg} kg · {item.hub_name}
                      </p>
                    ))}
                    <small>
                      {r.payment_status} · {r.settlement_status}
                    </small>
                    <Handover role={user.role} r={r} save={save} retail />
                  </article>
                ))}
              </div>
            </>
          )}
          {id ? (
            <Link to="/receipts">All receipts</Link>
          ) : (
            data.pending.length > 0 && (
              <>
                <h2>Ready to issue</h2>
                <div className="ledger-grid">
                  {data.pending.map((s) => (
                    <Issue markets={data.markets} key={s.source} sale={s} save={save} />
                  ))}
                </div>
              </>
            )
          )}
          <h2>Issued receipts</h2>
          {!rows.length && (
            <p>
              {id
                ? 'Receipt unavailable for this account.'
                : 'No receipts yet. A hub manager can issue one after inspection and a price lock or auction match.'}
            </p>
          )}
          <div className="ledger-grid">
            {rows.map((r) => (
              <Receipt key={r._id} row={r} role={user.role} origin={data.origin} save={save} />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
