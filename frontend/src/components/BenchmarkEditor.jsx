import { useEffect, useState } from 'react';
import axios from 'axios';

const api = '/api/v1/market';

export default function BenchmarkEditor() {
  const [manager, setManager] = useState(null);
  const [crops, setCrops] = useState([]);
  const [benchmarks, setBenchmarks] = useState([]);
  const [cropId, setCropId] = useState('');
  const [grade, setGrade] = useState('A');
  const [price, setPrice] = useState('');
  const [source, setSource] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    async function load() {
      try {
        const { data: { data: meta } } = await axios.get(api + '/meta', options);
        if (!meta.benchmarkManager) return;
        const result = await axios.get(api + '/benchmarks', options);
        if (controller.signal.aborted) return;
        setManager(meta.benchmarkManager);
        setCrops(meta.crops);
        setBenchmarks(result.data.data);
      } catch {
        if (!controller.signal.aborted) setError('Could not load benchmark prices. Reload this page to try again.');
      }
    }
    load();
    return () => controller.abort();
  }, []);

  const current = benchmarks.find(b => b.crop._id === cropId && b.grade === grade);
  function resetDraft() {
    setPrice(''); setSource(''); setError(''); setMessage('');
  }

  async function publish(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const response = await axios.post(api + '/benchmarks', { cropId, grade, benchmark_price_bdt: price, source });
      const saved = response.data.data;
      setBenchmarks(rows => [...rows.filter(b => b.crop._id !== cropId || b.grade !== grade), saved]);
      setMessage('Published ' + saved.crop.name + ', grade ' + grade + ' at BDT ' + saved.benchmark_price_bdt.toFixed(2) + '/kg.');
      setPrice(''); setSource('');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not publish this price. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  if (!manager) return error ? <p className="alert-error" role="alert">{error}</p> : null;
  return <section className="card inspection-form" aria-labelledby="benchmark-heading">
    <h2 id="benchmark-heading">Marketplace benchmark prices</h2>
    <form onSubmit={publish}>
      <fieldset disabled={busy}>
        <div className="form-grid">
          <label className="form-field">Benchmark crop
            <select required value={cropId} onChange={e => { setCropId(e.target.value); resetDraft(); }}>
              <option value="">Choose a crop</option>
              {crops.map(c => <option key={c._id} value={c._id}>{c.name}</option>)}
            </select>
          </label>
          <label className="form-field">Benchmark grade
            <select value={grade} onChange={e => { setGrade(e.target.value); resetDraft(); }}>
              {['A', 'B', 'C'].map(g => <option key={g}>{g}</option>)}
            </select>
          </label>
          <label className="form-field">Price (BDT/kg)
            <input required type="number" min="0.01" step="0.01" value={price} onChange={e => setPrice(e.target.value)} />
          </label>
          <label className="form-field">Price source (optional)
            <input maxLength={160} placeholder="e.g. dated DAM report" value={source} onChange={e => setSource(e.target.value)} />
          </label>
        </div>
        {cropId && <p>{current ? 'Current benchmark: BDT ' + current.benchmark_price_bdt.toFixed(2) + '/kg' : 'No benchmark published for this crop and grade.'}</p>}
        <div><button type="submit" className="btn btn-primary">{busy ? 'Publishing…' : 'Publish benchmark'}</button></div>
      </fieldset>
    </form>
    {message && <p className="verified" role="status">{message}</p>}
    {error && <p className="alert-error" role="alert">{error}</p>}
  </section>;
}
