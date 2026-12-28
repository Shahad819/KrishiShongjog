import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import BenchmarkEditor from '../components/BenchmarkEditor';
import QRCode from 'qrcode';
import './batches.css';

const api = '/api/v1/batches';
const dateText = value => new Date(value).toLocaleString();
async function request(url, options) {
  const token=JSON.parse(localStorage.getItem('shashyaSetuUser')||'null')?.token;
  const response = await fetch(url, {...options,headers:{...options?.headers,...(token?{Authorization:'Bearer '+token}:{})}});
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Could not complete the request.');
  return data;
}
function LoadError({ message }) {
  return <p className="alert-error" role="alert">{message} <a href={location.href}>Reload page</a></p>;
}
function Status({ value }) {
  const tone = { Approved: 'badge-good', Rejected: 'badge-warn' }[value] || 'badge-neutral';
  return <span className={'badge ' + tone}>{value}</span>;
}

export function BatchQueue() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('All deliveries');
  useEffect(() => {
    const controller = new AbortController();
    let timer;
    async function refreshQueue() {
      try {
        const fresh = await request(api, { signal: controller.signal });
        if (!controller.signal.aborted) { setRows(fresh); setError(''); }
      } catch (err) {
        if (!controller.signal.aborted) setError(err.message);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refreshQueue, 3000);
      }
    }
    refreshQueue();
    return () => { controller.abort(); clearTimeout(timer); };
  }, []);
  const visible = rows?.filter(row => filter === 'All deliveries' || row.status === filter);
  return <section className="batch-area">
    <header className="section-header">
      <div><h1 className="page-title">Incoming batches</h1><p className="page-subtitle">New crop listings appear here automatically. Select a batch to grade it or review its history.</p></div>
      <label className="form-field">Inspection status
        <select value={filter} onChange={e => setFilter(e.target.value)}>
          {['All deliveries', 'Awaiting inspection', 'Approved', 'Rejected'].map(value => <option key={value}>{value}</option>)}
        </select>
      </label>
    </header>
    <BenchmarkEditor />
    {error && <LoadError message={error} />}
    {!rows && !error && <p role="status">Loading deliveries…</p>}
    {visible?.length === 0 && <p className="card">No deliveries match this view.</p>}
    <div className="delivery-grid">{visible?.map(row =>
      <Link key={row.id} to={'/batches/' + encodeURIComponent(row.id)} className="card delivery-link">
        <div className="batch-row"><strong>{row.id}</strong><Status value={row.status} /></div>
        <h2>{row.crop} · {row.quantityKg} kg</h2>
        <p>{row.farmer} · {row.hub}</p><p>Listing {row.listingId}</p>
      </Link>)}</div>
  </section>;
}

export function BatchDetail() {
  const { id } = useParams();
  return <Delivery key={id} id={id} />;
}
function Delivery({ id }) {
  const endpoint = api + '/' + encodeURIComponent(id);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [grade, setGrade] = useState('');
  const [note, setNote] = useState('');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [check, setCheck] = useState(null);
  const [qr, setQr] = useState('');
  const batch = data?.batch;
  const current = batch?.inspections.at(-1);
  const destination = new URL('/batches/' + encodeURIComponent(id), data?.publicOrigin || location.origin).href;
  useEffect(() => {
    const controller = new AbortController();
    request(endpoint, { signal: controller.signal }).then(setData)
      .catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [endpoint]);

  async function save(event) {
    event.preventDefault();
    const decision = event.nativeEvent.submitter?.value;
    if (busy || !decision) return;
    setBusy(true); setError(''); setCheck(null);
    try {
      const updated = await request(endpoint + (current ? '/corrections' : '/inspections'), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision, grade, note, revision: batch.inspections.length }),
      });
      setData({ ...data, batch: updated });
      setEditing(false); setNote(''); setGrade('');
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  async function verify() {
    setBusy(true); setError(''); setCheck(null);
    try {
      const result = await request(endpoint + '/verify');
      setData({ ...data, batch: result.batch }); setCheck(result);
      setEditing(false); setGrade(''); setNote('');
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  async function generateQR() {
    try { setQr(await QRCode.toDataURL(destination, { width: 256, margin: 4, errorCorrectionLevel: 'M' })); }
    catch { setError('Could not generate the QR code for this address.'); }
  }
  return <article className="batch-area">
    <Link to="/batches" className="back-link">← Incoming batches</Link>
    <header className="section-header">
      <div><h1 className="page-title">Batch {id}</h1>
        {data && <p className="page-subtitle">{data.manager ? 'Local demo hub manager · ' + data.manager : 'Read-only batch record'}</p>}
      </div>
      {batch && <Status value={current?.decision || 'Awaiting inspection'} />}
    </header>
    {error && <LoadError message={error} />}
    {!batch && !error && <p role="status">Loading delivery…</p>}
    {batch && <>
      <div className="batch-grid">
        <section className="card">
          <h2>Delivery details</h2>
          <dl className="facts">
            <dt>Farmer</dt><dd>{batch.farmerName}</dd><dt>Crop</dt><dd>{batch.cropName}</dd>
            <dt>Hub</dt><dd>{batch.hubName}</dd><dt>{id.endsWith('.1') ? 'Listed quantity' : 'Delivered'}</dt><dd>{batch.quantityKg} kg</dd>
            <dt>Marketplace listing</dt><dd>{batch.listingId}</dd>
            <dt>Advertised grade</dt><dd>{batch.advertisedGrade}</dd>
            <dt>Latest observed grade</dt><dd>{current?.grade || 'Awaiting inspection'}</dd>
          </dl>
        </section>
        <section className="card">
          <h2>Batch QR code</h2>
          {qr ? <div className="qr"><img src={qr} width="224" height="224" alt={'QR code for batch ' + id} /><a href={destination}>{destination}</a></div>
            : <button className="btn btn-outline" onClick={generateQR}>Generate QR code</button>}
        </section>
      </div>
      {data.manager && <section className="card inspection-form">
        <h2>{current ? 'Correct an inspection' : 'Inspect this delivery'}</h2>
        {!current || editing ? <form onSubmit={save}>
          <fieldset disabled={busy}>
            <label className="form-field">Observed grade
              <select required value={grade} onChange={e => setGrade(e.target.value)}>
                <option value="">Choose a grade</option>{['A','B','C'].map(g => <option key={g}>{g}</option>)}
              </select>
            </label>
            <label className="form-field">{current ? 'Correction reason (required)' : 'Inspection note (optional)'}
              <textarea rows="2" maxLength={500} required={Boolean(current)} value={note} onChange={e => setNote(e.target.value)} />
            </label>
            <p>Rejecting a batch permanently removes listing {batch.listingId} from the marketplace. Its inspection history stays available here.</p>
            <div className="batch-actions">
              <button type="submit" value="Approved" className="btn btn-primary">{current ? 'Save as approved' : 'Approve batch'}</button>
              <button type="submit" value="Rejected" className="btn reject">{current ? 'Save as rejected' : 'Reject batch'}</button>
              {current && <button className="btn btn-outline" type="button" onClick={() => setEditing(false)}>Cancel</button>}
            </div>
          </fieldset>
        </form> : <button className="btn btn-outline" disabled={busy} onClick={() => { setEditing(true); setGrade(current.grade); setNote(''); }}>Add correction</button>}
      </section>}
      <section className="card">
        <div className="batch-row"><h2>Delivery history</h2><button className="btn btn-outline" disabled={busy} onClick={verify}>Verify history</button></div>
        {check && <p className={check.valid ? 'verified' : 'alert-error'} role="status">{check.message}</p>}
        <ol className="timeline">
          <li><strong>{id.endsWith('.1') ? 'Listing submitted for inspection' : 'Delivery received'}</strong><p>{dateText(batch.receivedAt)} · {batch.hubName}</p></li>
          {batch.inspections.map((entry, index) => <li key={index}>
            <strong>{entry.kind} {index + 1} · {entry.decision} · Grade {entry.grade}</strong>
            <p>{dateText(entry.inspectedAt)} · {entry.managerName} ({entry.managerId})</p>
            {entry.note && <p className="entry-note">{entry.note}</p>}
          </li>)}
        </ol>
      </section>
    </>}
  </article>;
}
