import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ScanLine, Cloud, Cpu, ImagePlus, History, ArrowLeft, Leaf } from 'lucide-react';
import axios from 'axios';
import './crop-doctor.css';

const api = '/api/v1/crop-disease';
const extra = ['Onion', 'Garlic', 'Eggplant', 'Maize', 'Papaya', 'Wheat', 'Cucumber', 'Other / unknown'];
const method = (s) => (s.provider === 'local' ? 'Local · ConvNeXt-Tiny' : 'External · Pl@ntNet');
const when = (s) => new Date(s.createdAt).toLocaleString();
const pct = (n) => (n < 0.001 ? '<0.1%' : n > 0.999 ? '>99.9%' : (n * 100).toFixed(1) + '%');

function Result({ scan }) {
  return (
    <section className="cd-box cd-result" aria-live="polite">
      <span className="cd-tag">{method(scan)}</span>
      <h2>{scan.uncertain ? 'Uncertain match' : scan.predictions[0].label}</h2>
      <p>
        {scan.crop} · {when(scan)}
      </p>
      {scan.uncertain && (
        <p className="cd-note">Try a brighter, sharper close-up before drawing conclusions.</p>
      )}
      <h3>Possible matches</h3>
      {scan.predictions.map((p, i) => (
        <div key={i} className="cd-match">
          <div>
            <span>
              {p.label}
              {p.code && ' · ' + p.code}
            </span>
            <b>{pct(p.score)}</b>
          </div>
          <progress value={p.score} max="1" />
        </div>
      ))}
      <p className="cd-note">
        Scores show model confidence. An unsupported condition can still score highly. Ask an agricultural
        extension officer before treating a crop.
      </p>
      {scan.provider === 'external' && (
        <small>
          Pl@ntNet engine {scan.version} · The crop selection is your note. Pl@ntNet analyzes the photo
          independently.
        </small>
      )}
    </section>
  );
}
export default function CropDoctor() {
  const role = JSON.parse(localStorage.getItem('shashyaSetuUser')).role;
  const home = { FARMER: '/farmer-dashboard', HUB_MANAGER: '/hub-dashboard', ADMIN: '/admin-dashboard' }[
    role
  ];
  const [info, setInfo] = useState(null),
    [crop, setCrop] = useState('Tomato'),
    [mode, setMode] = useState('local');
  const [photo, setPhoto] = useState(''),
    [consent, agree] = useState(false),
    [busy, setBusy] = useState(false);
  const [past, viewPast] = useState(false);
  const [error, warn] = useState(''),
    [scan, show] = useState(null),
    [remaining, quota] = useState(null);
  useEffect(() => {
    axios
      .get(api)
      .then((r) => setInfo(r.data))
      .catch(() => warn('Cannot load scanner. Sign in again or refresh the page.'));
  }, []);
  const external = mode === 'external';
  function reset() {
    viewPast(false);
    warn('');
    show(null);
    agree(false);
    quota(null);
  }
  function choose(file) {
    reset();
    setPhoto('');
    if (!file) return;
    if (!['image/jpeg', 'image/png'].includes(file.type) || file.size > 5000000)
      return warn('Choose a JPEG or PNG up to 5 MB.');
    const reader = new FileReader();
    reader.onload = () => setPhoto(reader.result);
    reader.onerror = () => warn('Could not read the photo.');
    reader.readAsDataURL(file);
  }
  async function analyze(e) {
    e.preventDefault();
    setBusy(true);
    viewPast(false);
    warn('');
    show(null);
    quota(null);
    try {
      const { data } = await axios.post(api + '/detect', { crop, photo, provider: mode, consent });
      show(data.scan);
      quota(data.remaining);
      setInfo((prev) => ({ ...prev, scans: [data.scan, ...prev.scans].slice(0, 20) }));
    } catch (e) {
      warn(e.response?.data?.message || 'Unable to scan. Check the server connection.');
    } finally {
      setBusy(false);
    }
  }
  const ready = info?.[mode];
  return (
    <div className="crop-doctor">
      <Link to={home}>
        <ArrowLeft size={16} /> Dashboard
      </Link>
      <header>
        <span>
          <Leaf size={22} /> SHASHYASETU BD
        </span>
        <h1>Crop disease finder</h1>
        <p>Check visible symptoms with a photo of one plant.</p>
      </header>
      {error && <p role="alert">{error}</p>}
      {info && (
        <div className="cd-layout">
          <form className="cd-box" onSubmit={analyze}>
            <fieldset disabled={busy}>
              <legend>Scan method</legend>
              <div className="cd-modes">
                {['local', 'external'].map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={mode === m}
                    onClick={() => {
                      reset();
                      setMode(m);
                      if (m === 'local' && !info.crops.includes(crop)) setCrop('Tomato');
                    }}
                  >
                    {m === 'local' ? <Cpu size={18} /> : <Cloud size={18} />}
                    {m === 'local' ? 'Local model' : 'Pl@ntNet API'}
                  </button>
                ))}
              </div>
              <p>
                {external
                  ? 'Online · Limited coverage by crop. Rice support is unverified.'
                  : 'Offline · 37 classes for Mango, Potato, Rice and Tomato.'}
              </p>
              {!ready && (
                <p className="cd-note">
                  {external
                    ? 'External scans need PLANTNET_API_KEY in the server .env. Restart the server after adding it.'
                    : 'Missing local model. Run npm run model:check.'}
                </p>
              )}
              <label>
                Crop
                <select
                  value={crop}
                  onChange={(e) => {
                    reset();
                    setCrop(e.target.value);
                  }}
                >
                  {[...info.crops, ...(external ? extra : [])].map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label className="cd-upload">
                {photo ? <img src={photo} alt="Selected crop" /> : <ImagePlus size={34} />}
                <strong>{photo ? 'Change photo' : 'Choose a crop photo'}</strong>
                <small>JPEG or PNG · up to 5 MB</small>
                <input
                  aria-label="Crop photo"
                  type="file"
                  accept="image/jpeg,image/png"
                  onChange={(e) => choose(e.target.files[0])}
                />
              </label>
              {external && (
                <label className="cd-consent">
                  <input type="checkbox" checked={consent} onChange={(e) => agree(e.target.checked)} /> Send
                  this photo to Pl@ntNet for analysis.
                </label>
              )}
              <button className="cd-primary" disabled={!ready || !photo || busy || (external && !consent)}>
                <ScanLine size={19} />
                {busy ? 'Analyzing…' : external ? 'Scan with Pl@ntNet' : 'Scan locally'}
              </button>
              <small>Only the result is saved in your scan history.</small>
            </fieldset>
          </form>
          <div>
            {past && scan && (
              <p className="cd-note">Saved result from {when(scan)}. The current upload is separate.</p>
            )}
            {scan ? (
              <Result scan={scan} />
            ) : (
              <section className="cd-box">
                <h2>{busy ? 'Checking your photo…' : 'For a clearer result'}</h2>
                <p>
                  Use daylight and focus on the affected area. Keep the background simple and avoid shadows.
                </p>
                <p>
                  {external
                    ? 'Use a close-up of visible symptoms. Only the external scan sends your photo to Pl@ntNet.'
                    : crop === 'Potato'
                      ? 'Use a photo of the potato tuber. This model covers conditions such as scab and bruising.'
                      : 'Photograph a single leaf with its edges and any spots in focus.'}
                </p>
              </section>
            )}
            {remaining != null && (
              <p className="cd-note">Pl@ntNet reports {remaining} requests remaining today.</p>
            )}
            <section className="cd-box cd-log">
              <h2>
                <History size={20} /> Recent scans
              </h2>
              {!info.scans.length && <p>Your last 20 successful scans will appear here.</p>}
              {info.scans.map((s) => (
                <button
                  key={s._id}
                  disabled={busy}
                  onClick={() => {
                    show(s);
                    viewPast(true);
                    quota(null);
                    warn('');
                  }}
                >
                  <b>
                    {s.crop} · {s.uncertain ? 'Uncertain' : s.predictions[0].label}
                  </b>
                  <small>
                    {method(s)} · {when(s)}
                  </small>
                </button>
              ))}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
