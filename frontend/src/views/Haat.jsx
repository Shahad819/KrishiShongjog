import { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import {
  MapPin,
  Store,
  Truck,
  ChartNoAxesCombined,
  CalendarDays,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import './haat.css';
const api = '/api/v1/haat';
const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const amount = (n) => Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });
const money = (n) =>
  'BDT ' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const time = (n) => String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
const shift = (date, n) => new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10);
const saturday = (date) => shift(date, 6 - new Date(date).getUTCDay());
const err = (e) => e.response?.data?.message || e.message;
const options = (a) =>
  a.map((x) => (
    <option key={x.id} value={x.id}>
      {x.name}
    </option>
  ));
const market = (d, id) => d.markets.find((m) => m.id === id)?.name || 'Unknown';
const names = {
  villages: 'Villages',
  markets: 'Haats',
  vehicles: 'Vehicles',
  quotes: 'Price desk',
  rules: 'Travel rules',
};
const fields = {
  villages: ['name', 'district', 'lat', 'lon'],
  markets: ['name', 'lat', 'lon', 'open', 'close', 'commission', 'fee', 'days'],
  vehicles: ['name', 'capacity', 'base', 'rate', 'speed'],
  quotes: ['market', 'crop', 'grade', 'price', 'source', 'supply', 'demand', 'k'],
  rules: ['factor', 'minutes'],
  trip: ['village', 'crop', 'grade', 'kg', 'date', 'time'],
  plan: ['village', 'crop', 'grade', 'kg', 'date', 'time', 'margin'],
  report: ['market', 'crop', 'grade', 'date', 'kg', 'price'],
};
const labels = {
  lat: 'Latitude',
  lon: 'Longitude',
  name: 'Name',
  district: 'District',
  days: 'Weekly Haat days',
  open: 'Opens',
  close: 'Closes',
  commission: 'Commission (%)',
  fee: 'Other fees (BDT)',
  capacity: 'Capacity (kg)',
  base: 'Base fare (BDT)',
  rate: 'BDT per km',
  speed: 'Speed (km/h)',
  market: 'Haat',
  crop: 'Crop',
  grade: 'Grade',
  price: 'Price (BDT/kg)',
  source: 'Source / seller',
  supply: 'Baseline supply (kg)',
  demand: 'Demand (kg)',
  k: 'Sensitivity (0–1)',
  factor: 'Road multiplier',
  minutes: 'Selling time (min)',
  village: 'Your village',
  date: 'Haat date',
  time: 'Leave at (Dhaka)',
  margin: 'Extra travel threshold (BDT)',
  kg: 'Quantity (kg)',
};
function Inputs({ group, d, v, set }) {
  const change = (key, value) => set({ ...v, [key]: value });
  const lists = {
    village: d.villages.map((a) => ({ ...a, name: a.name + ', ' + a.district })),
    market: d.markets,
    crop: d.crops.map((name) => ({ name, id: name })),
    grade: ['A', 'B', 'C'].map((name) => ({ name, id: name })),
  };
  return (
    <div className="hs-fields">
      {fields[group].map((k) => {
        if (k === 'days')
          return (
            <fieldset key={k}>
              <legend>{labels[k]}</legend>
              {days.map((day, i) => (
                <label key={day}>
                  <input
                    type="checkbox"
                    checked={v.days.includes(i)}
                    onChange={(e) =>
                      change(k, e.target.checked ? [...v.days, i] : v.days.filter((x) => x !== i))
                    }
                  />
                  {day}
                </label>
              ))}
            </fieldset>
          );
        const type = ['name', 'district', 'source'].includes(k)
          ? 'text'
          : ['time', 'open', 'close'].includes(k)
            ? 'time'
            : k === 'date'
              ? 'date'
              : 'number';
        return (
          <label key={k}>
            {labels[k]}
            {lists[k] ? (
              <select required value={v[k] || ''} onChange={(e) => change(k, e.target.value)}>
                <option value="">Choose…</option>
                {options(lists[k])}
              </select>
            ) : (
              <input
                required
                type={type}
                step={type === 'number' ? 'any' : undefined}
                min={group === 'trip' ? (k === 'date' ? d.today : k === 'kg' ? 0.01 : undefined) : undefined}
                max={group === 'report' && k === 'date' ? d.today : undefined}
                value={v[k] ?? ''}
                onChange={(e) =>
                  change(
                    k,
                    type === 'number' && e.target.value !== '' ? +e.target.value : e.target.value,
                  )
                }
              />
            )}
          </label>
        );
      })}
    </div>
  );
}
function Config({ d, save, group }) {
  const blank = () => ({
    market: d.markets[0]?.id,
    crop: d.crops[0],
    grade: 'A',
    days: [],
    open: '06:00',
    close: '14:00',
    fee: 0,
    commission: 0,
    k: 0.3,
    factor: d.factor,
    minutes: d.minutes,
  });
  const [v, set] = useState(blank),
    [filter, search] = useState('');
  const rules = group === 'rules',
    list = rules ? [] : d[group];
  const send = async (values, remove = false) => {
    if (await save('/config', { group, id: values.id, remove, revision: d.revision, values }))
      set(blank());
  };
  return (
    <>
      <form
        className="hs-panel"
        onSubmit={(e) => {
          e.preventDefault();
          send(v);
        }}
      >
        <h2>
          {rules
            ? 'Travel rules'
            : (v.id ? 'Edit ' : 'Add ') +
              { villages: 'village', markets: 'Haat', vehicles: 'vehicle', quotes: 'market quote' }[
                group
              ]}
        </h2>
        <p>
          {
            {
              quotes:
                'Enter a seller-reported farm-gate buying price. Exclude app visits from baseline supply. Save again to renew a quote after seven days.',
              rules:
                'Road length is estimated from coordinates. A vehicle must leave enough time to sell before closing.',
              markets: 'Select one or more trading days. All times use Bangladesh local time.',
              villages: 'Demo coordinates are approximate. Use decimal degrees.',
              vehicles: 'Each estimate uses one vehicle for the full load.',
            }[group]
          }
        </p>
        <Inputs {...{ group, d, v, set }} />
        <button>{rules ? 'Save rules' : v.id ? 'Save changes' : 'Add record'}</button>
        {v.id && (
          <button type="button" className="light" onClick={() => set(blank())}>
            Cancel edit
          </button>
        )}
      </form>
      {!rules && (
        <section className="hs-panel">
          <h2>
            {names[group]} · {list.length}
          </h2>
          <input
            aria-label="Filter records"
            placeholder="Filter records"
            value={filter}
            onChange={(e) => search(e.target.value)}
          />
          {list
            .filter((a) =>
              (JSON.stringify(a) + market(d, a.market)).toLowerCase().includes(filter.toLowerCase()),
            )
            .map((a) => (
              <div key={a.id} className="hs-line">
                <div>
                  <b>{a.name || market(d, a.market) + ' · ' + a.crop + ' · ' + a.grade}</b>
                  <p>
                    {
                      {
                        quotes:
                          money(a.price) +
                          '/kg · ' +
                          a.source +
                          ' · ' +
                          a.supply +
                          ' kg supply / ' +
                          a.demand +
                          ' kg demand · ' +
                          new Date(a.updated).toLocaleDateString(),
                        villages: a.district + ' · ' + a.lat + ', ' + a.lon,
                        markets:
                          a.days?.map((i) => days[i]).join(', ') +
                          ' · ' +
                          a.open +
                          ' – ' +
                          a.close +
                          ' · ' +
                          a.commission +
                          '% + ' +
                          money(a.fee),
                        vehicles:
                          a.capacity +
                          ' kg · ' +
                          money(a.base) +
                          ' + ' +
                          money(a.rate) +
                          '/km · ' +
                          a.speed +
                          ' km/h',
                      }[group]
                    }
                  </p>
                </div>
                <div>
                  <button
                    className="light"
                    onClick={() => {
                      set(a);
                      window.scrollTo(0, 0);
                    }}
                  >
                    Edit
                  </button>
                  <button
                    className="warn"
                    onClick={() => window.confirm('Remove this record?') && send(a, true)}
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
        </section>
      )}
    </>
  );
}
function Reports({ d, save, admin }) {
  const [v, set] = useState({
    market: d.markets[0].id,
    crop: 'Diamond Potato',
    grade: 'A',
    date: d.today,
  });
  const [photo, show] = useState(''),
    [error, warn] = useState('');
  const selected = d.markets.find((m) => m.id === v.market);
  async function submit(e) {
    e.preventDefault();
    const form = e.currentTarget,
      file = form.elements.image.files[0];
    warn('');
    try {
      if (file?.size > 1000000) throw Error('Use a photo below 1 MB.');
      const photo = file
        ? await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(file);
          })
        : '';
      if (await save('/report', { ...v, photo })) {
        form.elements.image.value = '';
        set({ ...v, price: '', kg: '' });
      }
    } catch (e) {
      warn(err(e));
    }
  }
  return (
    <>
      {!admin && (
        <form className="hs-panel" onSubmit={submit}>
          <h2>Report a completed sale</h2>
          <p>
            Use the actual price before charges. One report per market, date, crop and grade. A confirmed
            receipt takes priority.
          </p>
          <Inputs group="report" {...{ d, v, set }} />
          <p>Trading days: {selected?.days.map((i) => days[i]).join(', ')}</p>
          <label>
            Optional receipt photo · JPG or PNG, 1 MB
            <input type="file" name="image" accept="image/jpeg,image/png" />
          </label>
          {error && <p role="alert">{error}</p>}
          <button>Submit price</button>
        </form>
      )}
      <section className="hs-panel">
        <h2>{admin ? 'Price review' : 'My reports and verified sales'}</h2>
        <p>
          Unusual prices are excluded until reviewed. With fewer than three observations the admin quote
          is the reference. Otherwise the median is used. The tolerance is 20%.
        </p>
        {photo && (
          <div>
            <img style={{ maxWidth: '100%', maxHeight: 360 }} src={photo} alt="Sale evidence" />
            <button onClick={() => show('')}>Close photo</button>
          </div>
        )}
        {!d.reports.length && <p>No sales reported yet.</p>}
        {d.reports.map((r) => (
          <div className="hs-line" key={r._id}>
            <div>
              <b>
                {market(d, r.market)} · {r.crop} {r.grade} · {money(r.price)}/kg
              </b>
              <p>
                {r.date} · {r.kg} kg · {r.status === 'Receipt' ? 'Verified receipt' : r.status}{' '}
                {r.flagged && <strong className="warn">Flagged for review</strong>}
              </p>
            </div>
            {admin && r.status !== 'Receipt' && (
              <div>
                {r.evidence && (
                  <button
                    className="light"
                    onClick={async () => {
                      try {
                        show((await axios.get(api + '/photo/' + r._id)).data.photo);
                        window.scrollTo(0, 0);
                      } catch (e) {
                        warn(err(e));
                      }
                    }}
                  >
                    Photo
                  </button>
                )}
                {['Approved', 'Rejected', 'Submitted']
                  .filter((s) => s !== r.status)
                  .map((s) => (
                    <button
                      key={s}
                      className={s === 'Rejected' ? 'warn' : 'light'}
                      onClick={() => save('/review/' + r._id, { status: s })}
                    >
                      {s === 'Approved' ? 'Approve' : s === 'Rejected' ? 'Reject' : 'Reset'}
                    </button>
                  ))}
              </div>
            )}
          </div>
        ))}
      </section>
    </>
  );
}
function VisitPlans({ d, save }) {
  return (
    <section className="hs-panel">
      <h2>My visit plans</h2>
      {!d.visits.length && <p>Find a Haat and confirm a visit to see it here.</p>}
      {d.visits.map((v) => (
        <div className="hs-line" key={v._id}>
          <div>
            <b>{market(d, v.market)} · {v.date}</b>
            <p>{v.crop} · Grade {v.grade} · {amount(v.kg)} kg · {v.status}</p>
          </div>
          {v.status !== 'Cancelled' && (
            <button className="warn" onClick={() => save('/cancel/' + v._id, {})}>Cancel visit</button>
          )}
        </div>
      ))}
    </section>
  );
}

function MarketScene() {
  return (
    <svg viewBox="0 0 185 120" aria-hidden="true">
<circle cx="130" cy="51" r="34" fill="#f5c968"/>
<path d="M0 105Q60 44 100 72T185 58V120H0" fill="#45845b"/>
<path d="M0 108Q120 102 185 62V120H0" fill="#88ac65"/>
<path d="M185 86Q115 74 0 119H85L185 100" fill="#c0cc73"/>
<path d="M185 98L91 120H121L185 105M0 120Q98 89 185 90Q93 93 23 120" fill="#edd080"/>
<path d="M57 87V67H98V87" fill="#ffd87b"/><path d="M49 68L61 54H92L104 68M109 68L121 54H152L164 68" fill="#dc7947"/>
<path d="M117 87V67H155V87" fill="#e9a65c"/>
<path d="M63 75H92V87H63M123 75H149V87H123" fill="#184838"/>
<path d="M50 68h54M109 68h55" stroke="#ffe7aa" strokeWidth="4" strokeDasharray="7 6"/>
<path d="M95 26q5 -2 7 4q4 -6 9 -5m32 8q5 -2 7 4q3 -5 8 -4" stroke="#f9e7ac" strokeWidth="1.9" fill="none"/>
</svg>
  );
}

function FarmerPlanner({ d, save }) {
  const initial = () => ({
    village: d.villages.find((v) => v.name === d.home)?.id || d.villages[0]?.id || '',
    crop: d.crops.includes('Red Tomato') ? 'Red Tomato' : (d.crops[0] || ''),
    grade: 'A', kg: 100, date: saturday(d.today), time: '08:00',
    // Use the highest positive net with actual visit records and no simulated arrivals.
    margin: 0, extra: 0,
  });
  const [trip, setTrip] = useState(initial);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('Confirmed');
  const output = useRef(null);
  const pick = result?.rows.find((r) => r.id === result.pick);
  const second = result?.rows[1];
  const previous = d.visits.find((v) => v.date === trip.date && v.crop === trip.crop &&
    v.grade === trip.grade && v.status !== 'Cancelled');
  const saved = previous && previous.market === pick?.id && previous.kg === trip.kg &&
    previous.status === status;

  function change(next) {
    setTrip(next);
    setResult(null);
    setError('');
    setStatus('Confirmed');
  }
  async function search(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setResult(null);
    setError('');
    try {
      const { data } = await axios.post(api + '/plan', trip);
      setResult(data);
    } catch (e) {
      setError(err(e));
    } finally {
      setBusy(false);
      if (window.matchMedia('(max-width: 1040px)').matches) {
        requestAnimationFrame(() => output.current?.scrollIntoView({ block: 'nearest' }));
      }
    }
  }
  async function confirm() {
    if (!pick || saved || busy) return;
    setBusy(true);
    try {
      await save('/visit', { ...trip, status, market: pick.id });
    } finally {
      setBusy(false);
    }
  }
  let message = 'Try another date or an earlier departure to allow enough time to sell.';
  if (trip.kg > Math.max(...d.vehicles.map((v) => v.capacity))) message = 'No vehicle can carry this load. Try a smaller quantity.';
  else if (result?.rows.length) message = 'Estimated costs meet or exceed the sale amount. Try another load or market day.';
  else if (result?.skipped.some((r) => r.reason === 'Price expired or unavailable')) message = 'No recent price is available. Ask the hub to update the market quotes.';
  else if (result?.skipped.some((r) => r.reason === 'No matching crop and grade')) message = 'Check the crop, grade and trading day. A matching price quote is required.';

  return (
    <div className="hs-search">
      <form onSubmit={search} className="hs-panel hs-trip">
        <fieldset disabled={busy}>
          <div className="hs-line top">
            <h2>Your trip</h2>
            <button type="button" className="light" onClick={() => change(initial())}>Reset</button>
          </div>
          <Inputs group="trip" d={d} v={trip} set={change} />
          <div className="hs-loads">
            <strong>Try a load</strong>
            {[100, 1000, 2500].map((kg) => (
              <button type="button" key={kg} aria-pressed={trip.kg === kg}
                onClick={() => change({ ...trip, kg })}>{amount(kg)} kg</button>
            ))}
          </div>
          <button className="hs-action" type="submit">
            Find best Haat <ArrowRight size={18} aria-hidden="true" />
          </button>
          {d.listings.length > 0 && (
            <details className="hs-fill">
              <summary>Use an available listing</summary>
              <label>Fill crop, grade and quantity
                <select value="" onChange={(e) => {
                  const l = d.listings.find((x) => x.id === e.target.value);
                  if (l) change({ ...trip, crop: l.crop, kg: l.kg, grade: l.grade });
                }}>
                  <option value="">Choose a listing</option>
                  {d.listings.map((l) => <option key={l.id} value={l.id}>{l.crop} · Grade {l.grade} · {amount(l.kg)} kg · {l.id}</option>)}
                </select>
              </label>
            </details>
          )}
        </fieldset>
      </form>
      <section ref={output} className="hs-panel hs-answer" aria-live="polite" aria-busy={busy}>
        {!pick ? (
          <div className="hs-wait">
            <MarketScene />
            <h2>{error ? 'Could not search' : result ? 'No suitable Haat' : busy ? 'Checking markets…' : 'Where should I sell?'}</h2>
            <p>{error || (result ? message : 'Select Find best Haat to see your estimated earnings after transport, commission and fees.')}</p>
          </div>
        ) : (
          <>
            <div className="hs-banner">
              <MarketScene />
              <small>SUGGESTED HAAT</small>
              <h2>{pick.name}</h2>
              <strong>{money(pick.net)}</strong>
              <p>Estimated take-home amount</p>
            </div>
            <div className="hs-info">
              <p>{amount(trip.kg)} kg · {trip.crop} · Grade {trip.grade} · {days[new Date(trip.date).getUTCDay()]} {trip.date}</p>
              <div className="hs-facts">
                <span>Vehicle<b>{pick.vehicle}</b></span>
                <span>Distance<b>{pick.km} km</b></span>
                <span>Arrival<b>{time(pick.arrival)}</b></span>
              </div>
              <p>Estimated price of <b>{money(pick.predicted)}/kg</b>.{' '}
                {!second ? 'Only this Haat fits your trip.' : pick.net === second.net
                  ? 'This Haat ties for the highest net earnings.'
                  : 'You could take home ' + money(pick.net - second.net) + ' more than at the next best market.'}
              </p>
              <details>
                <summary>How was this calculated?</summary>
                <dl>
                  {[['Gross sale',pick.gross],['Transport',-pick.transport],['Commission',-pick.commission],
                    ['Market fee',-pick.fee],['Estimated net',pick.net]].map(([k,n]) =>
                    <div key={k}><dt>{k}</dt><dd>{money(n)}</dd></div>)}
                </dl>
                <p>Expected supply is {amount(pick.supply)} kg, including your load and {amount(pick.incoming)} kg from other visits. Demand is {amount(pick.demand)} kg.</p>
                <p>{pick.cut ? 'Oversupply lowers the reference price by ' + pick.cut + '%.' : 'The reference price applies.'} The estimate assumes the full load sells and excludes production costs.</p>
              </details>
              <details>
                <summary>Visit status · {status}</summary>
                <label>Visit status
                  <select value={status} onChange={(e) => setStatus(e.target.value)} disabled={busy}>
                    <option>Confirmed</option><option>Tentative</option><option>Departed</option>
                  </select>
                </label>
              </details>
              {previous && !saved && <p>Saving replaces your {market(d, previous.market)} visit for this crop, grade and date.</p>}
              <button className="hs-action" type="button" disabled={busy || saved} onClick={confirm}>
                {saved ? 'Visit saved' : previous ? 'Update visit' : status === 'Confirmed' ? 'Confirm visit' : 'Save visit'}
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

function AdminPreview({ d }) {
  const initial = () => ({
    village: d.villages.find((v) => v.name === d.home)?.id || d.villages[0].id,
    crop: 'Diamond Potato',
    grade: 'A',
    kg: 1000,
    date: saturday(d.today),
    time: '08:00',
    margin: 0,
    target: d.markets[0].id,
    extra: 0,
  });
  const [v, setDraft] = useState(initial),
    [result, update] = useState(null),
    [error, warn] = useState('');
  function set(next) {
    update(null);
    setDraft(next);
  }
  useEffect(() => {
    let active = true;
    const run = async () => {
      try {
        const r = await axios.post(api + '/plan', v);
        if (active) {
          update(r.data);
          warn('');
        }
      } catch (e) {
        if (active) {
          warn(err(e));
          update(null);
        }
      }
    };
    const t = setTimeout(run, 160),
      timer = setInterval(run, 15000);
    return () => {
      active = false;
      clearTimeout(t);
      clearInterval(timer);
    };
  }, [v, d]);
  const pick = result?.rows.find((a) => a.id === result.pick);
  return (
    <>
      <section className="hs-panel">
        <div className="hs-line top">
          <h2>Plan a market trip</h2>
          <button className="light" onClick={() => set(initial())}>
            Saturday demo
          </button>
        </div>
        <Inputs group="plan" {...{ d, v, set }} />
        <p>
          Choose the nearest positive offer within the threshold of the highest estimated earnings. Use
          zero for maximum earnings.
        </p>
      </section>
      <section className="hs-panel hs-sim">
        <div>
          <h3>What if more farmers arrive?</h3>
          <p>Simulation only · 100 kg per farmer</p>
        </div>
        <label>
          Target Haat
          <select value={v.target} onChange={(e) => set({ ...v, target: e.target.value })}>
            {options(d.markets)}
          </select>
        </label>
        <label>
          Extra farmers · {v.extra / 100} ({amount(v.extra)} kg)
          <input
            type="range"
            min="0"
            max="100"
            value={v.extra / 100}
            onChange={(e) => set({ ...v, extra: +e.target.value * 100 })}
          />
        </label>
        <button className="light" onClick={() => set({ ...v, extra: 0 })}>
          Reset
        </button>
      </section>
      {error && <p role="alert">{error}</p>}
      {result && (
        <>
          {pick ? (
            <section className="hs-winner" aria-live="polite">
              <div>
                <small>
                  {v.extra ? 'SIMULATION' : 'RECOMMENDED HAAT'} · {days[new Date(v.date).getUTCDay()]}{' '}
                  {v.date}
                </small>
                <h2>{pick.name}</h2>
                <p>
                  {pick.vehicle} · {pick.km} km · Arrive {time(pick.arrival)} · Trade {pick.open}–
                  {pick.close}
                </p>
                <p>
                  {result.rows.length > 1 && pick.id === result.rows[0].id
                    ? money(pick.net - result.rows[1].net) + ' ahead of ' + result.rows[1].name + '. '
                    : ''}
                  {pick.id === result.rows[0].id
                    ? 'Highest estimated net earnings after travel, commission and fees.'
                    : 'Closer market within your extra travel threshold.'}
                </p>
              </div>
              <div>
                <small>ESTIMATED NET EARNINGS</small>
                <h2>{money(pick.net)}</h2>
                <p>{money(pick.net / v.kg)} per kg after costs</p>
              </div>
            </section>
          ) : (
            <div className="hs-panel">
              No viable trip. Check the date, departure time, crop, grade and load.
            </div>
          )}
          <div className="hs-cards">
            {result.rows.map((r, i) => (
              <article className={'hs-panel ' + (r.id === pick?.id ? 'chosen' : '')} key={r.id}>
                <small>
                  #{i + 1} BY EARNINGS · {r.km} KM
                </small>
                <h3>{r.name}</h3>
                <h2>{money(r.net)}</h2>
                <p>
                  {r.vehicle} · Arrive {time(r.arrival)} · Closes {r.close}
                </p>
                <div className="hs-prices">
                  {money(r.price)} <ArrowRight size={16} /> {money(r.predicted)}/kg
                </div>
                <small>Reference to projected price</small>
                <p>
                  {r.source} · {r.confidence} confidence
                </p>
                <p>
                  {r.receipts} verified · {r.reports} reports · {r.flagged} flagged
                </p>
                <small>
                  Updated {new Date(r.updated).toLocaleString('en-GB', { timeZone: 'Asia/Dhaka' })} Dhaka
                </small>
                <div className="hs-meter">
                  <div
                    style={{
                      width: Math.min(100, r.load) + '%',
                      background: r.load > 100 ? '#c05a24' : '#24845c',
                    }}
                  />
                </div>
                <b>
                  {r.load}% of demand ·{' '}
                  {r.load > 150
                    ? 'Severe oversupply'
                    : r.load > 120
                      ? 'Oversupplied'
                      : r.load > 100
                        ? 'High supply'
                        : r.load >= 70
                          ? 'Balanced'
                          : 'Low supply'}
                </b>
                <p>
                  {amount(r.supply)} / {amount(r.demand)} kg · {amount(r.incoming)} kg from other visits
                </p>
                {r.load > 100 && (
                  <p className="warn">Price may fall by {r.cut}%. Some stock may remain unsold.</p>
                )}
                <dl>
                  {[
                    ['Gross sale', r.gross],
                    ['Transport', r.transport],
                    ['Commission', r.commission],
                    ['Other fees', r.fee],
                  ].map(([k, n]) => (
                    <div key={k}>
                      <dt>{k}</dt>
                      <dd>{money(n)}</dd>
                    </div>
                  ))}
                </dl>
              </article>
            ))}
          </div>
          {result.skipped.map((x) => (
            <p key={x.name}>
              {x.name} · {x.reason}
            </p>
          ))}
          <details className="hs-panel">
            <summary>How the estimate works</summary>
            <p>
              We combine the admin quote (weight 3), eligible farmer reports (1, or 3 for approved
              photos) and completed receipts (5). We exclude flagged reports. Confirmation of a sale and
              delivery replaces the same farmer's report for that Haat, date, crop and grade.
            </p>
            <p>
              Supply includes baseline stock, your load and other visit plans weighted at 30% tentative,
              80% confirmed or 100% departed. The price reduction is sensitivity times the excess supply
              fraction, capped at 40%. These percentages are demo assumptions.
            </p>
            <p>
              Net earnings = projected price × quantity − fare − commission − fees. Production costs are
              excluded. Extra farmers only affect this preview.
            </p>
          </details>
          <p>
            Estimates assume the whole lot sells. Prices, distances and supply are indicative. Travel
            uses straight-line distance × {d.factor}, with {d.minutes} minutes to sell. Planning does not
            reserve stock or change a locked price.
          </p>
        </>
      )}
    </>
  );
}
export default function Haat() {
  const admin = JSON.parse(localStorage.getItem('shashyaSetuUser')).role === 'ADMIN';
  const [d, set] = useState(null),
    [tab, select] = useState('plan'),
    [msg, say] = useState('');
  function load(signal) {
    return axios.get(api, { signal }).then(({ data }) => {
      set(data);
      say('');
      return true;
    }).catch((e) => {
      if (!axios.isCancel(e)) say(err(e));
      return false;
    });
  }
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, []);
  async function save(path, body) {
    try {
      await axios.post(api + path, body);
      const refreshed = await load();
      say(refreshed ? 'Saved successfully.' : 'Saved. Reload the page to see the latest records.');
      return true;
    } catch (e) {
      say(err(e));
      return false;
    }
  }
  const tabs = admin
    ? { plan: 'Market preview', ...names, report: 'Review sales' }
    : { plan: 'Trip planner' };
  const icons = [ChartNoAxesCombined, MapPin, Store, Truck, ChartNoAxesCombined, CalendarDays, Store];
  return (
    <main className="hs" translate="no">
      <header className="hs-line top">
        <div>
          <small>SHASHYASETU BD / {admin ? 'ADMIN' : 'FARMER'}</small>
          <h1>HaatSathi</h1>
          <p>Find the best market for your load using estimated prices and travel costs.</p>
        </div>
        {(admin || tab !== 'plan') && <button
          className="light"
          onClick={() => {
            say('');
            load();
          }}
        >
          <RefreshCw size={15} /> Refresh
        </button>}
      </header>
      <nav>
        {Object.entries(tabs).map(([key, title], i) => {
          const Icon = icons[i];
          return (
            <button
              key={key}
              className={key === tab ? '' : 'light'}
              onClick={() => {
                select(key);
                say('');
              }}
            >
              <Icon size={16} />
              {title}
            </button>
          );
        })}
      </nav>
      {d && msg && (
        <div role="status" onClick={() => say('')}>
          {msg} ×
        </div>
      )}
      {!d && !msg && <p>Loading HaatSathi…</p>}
      {!d && msg && <div role="alert">{msg} <button type="button" onClick={() => load()}>Retry</button></div>}
      {d &&
        (tab === 'plan' ? (
          admin ? <AdminPreview d={d} /> : <FarmerPlanner d={d} save={save} />
        ) : tab === 'visits' ? (
          <VisitPlans d={d} save={save} />
        ) : tab === 'report' ? (
          <Reports {...{ d, admin, save }} />
        ) : (
          <Config key={tab} {...{ d, save, group: tab }} />
        ))}
    </main>
  );
}
