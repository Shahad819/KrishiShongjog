import { useLanguage } from '../i18n';
import { useEffect, useState } from 'react';
import axios from 'axios';
import './demand-pools.css';

const POOL_API = '/api/v1/buyer-demand-pools';
const RESERVATION_API = '/api/v1/buyer-reservations';
const LISTING_API = POOL_API + '/available-listings';
const CONFIRMATION_API = '/api/v1/farmer-pool-confirmations';
const PRICE_LOCK_API = '/api/v1/price-locks';

const REQUIRED_BUYERS = 3;

const taka = value =>
  `BDT ${Number(value || 0).toLocaleString('en-BD')}`;

const formatDate = value =>
  value ? new Date(value).toLocaleString() : '—';

function getStoredUser() {
  try {
    return JSON.parse(localStorage.getItem('shashyaSetuUser') || 'null');
  } catch {
    return null;
  }
}

const conditionLabels = {
  minimumBuyersReached: 'Minimum 3 unique buyers',
  stockFullyReserved: 'All listing stock reserved',
  customerOrStockThresholdReached: 'Buyer or stock requirement',
  minimumQuantityReached: 'Minimum quantity (informational)',
  targetPriceAgreed: 'All reservations agree to target price',
  farmerConfirmed: 'Farmer availability confirmed',
  deadlineNotPassed: 'Reservation deadline not passed',
  poolStillOpen: 'Pool is available for price locking',
};

export default function DemandPoolsView() {
  const { t } = useLanguage();
  const [user] = useState(getStoredUser);

  const role = user?.role;
  const token = user?.token;

  const isFarmer = role === 'FARMER';
  const isBuyer = role === 'BUYER';
  const isAdmin = role === 'ADMIN';

  const [tab, setTab] = useState('all');
  const [pools, setPools] = useState([]);
  const [listings, setListings] = useState([]);
  const [deliveryHubs, setDeliveryHubs] = useState([]);
  const [buyerReservedPoolIds, setBuyerReservedPoolIds] = useState([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const [selectedPool, setSelectedPool] = useState(null);
  const [readiness, setReadiness] = useState(null);

  const [poolForm, setPoolForm] = useState({
    listingId: '',
    targetPriceBdt: '',
    minimumQuantityKg: '500',
    minimumBuyers: String(REQUIRED_BUYERS),
    deadline: '',
  });

  const [joinForm, setJoinForm] = useState({
    quantityKg: '',
    deliveryHubId: localStorage.getItem('krishiSelectedPickupHub') || '',
  });

  // Attach the JWT to every protected API request.
  function authConfig() {
    return {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    };
  }

  function resetBuyerForm() {
    setJoinForm({
      quantityKg: '',
      deliveryHubId: localStorage.getItem('krishiSelectedPickupHub') || '',
    });
  }

  async function loadData() {
    if (!token) {
      setError('Your login session is missing. Please log in again.');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const requests = [axios.get(POOL_API, authConfig())];
      if (isBuyer) requests.push(axios.get(`${RESERVATION_API}/buyer/${encodeURIComponent(user._id)}`, authConfig()));

      if (isFarmer) {
        requests.push(
          axios.get(LISTING_API, authConfig())
        );
      }

      const responses = await Promise.all(requests);

      setPools(responses[0].data.pools || []);
      setDeliveryHubs(responses[0].data.deliveryHubs || []);
      if (isBuyer) {
        const reservations = responses[1]?.data?.reservations || [];
        setBuyerReservedPoolIds(reservations.filter(row => row.demand_pool && ['PENDING', 'CONFIRMED'].includes(row.status)).map(row => String(row.demand_pool._id || row.demand_pool)));
      }

      if (isFarmer) {
        const options = responses[1].data.data || [];
        setListings(options);
        setPoolForm(form => !form.listingId || options.some(row => row._id === form.listingId)
          ? form : { ...form, listingId: '', targetPriceBdt: '', minimumQuantityKg: '500' });
      } else {
        setListings([]);
      }
    } catch (err) {
      setError(
        err.response?.data?.message ||
        'Could not load demand pools and crop listings.'
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
    // Load data when the authenticated user or role changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, role, tab, user?._id]);

  function handleListingChange(listingId) {
    const listing = listings.find(item => item._id === listingId);

    setPoolForm(current => ({
      ...current,
      listingId,
      targetPriceBdt: listing
        ? String(listing.asking_price_bdt)
        : '',
      minimumQuantityKg: listing
        ? String(Math.min(500, listing.available_kg))
        : '500',
    }));
  }

  async function createPool(event) {
    event.preventDefault();

    if (!isFarmer) {
      setError('Only farmers can create demand pools.');
      return;
    }

    setBusy(true);
    setError('');
    setMessage('');

    try {
      await axios.post(
        POOL_API,
        {
          listingId: poolForm.listingId,
          targetPriceBdt: Number(poolForm.targetPriceBdt),
          minimumQuantityKg: Number(poolForm.minimumQuantityKg),
          minimumBuyers: REQUIRED_BUYERS,
          deadline: new Date(poolForm.deadline).toISOString(),
        },
        authConfig()
      );

      setMessage('Demand pool created successfully.');
      setTab('all');

      setPoolForm({
        listingId: '',
        targetPriceBdt: '',
        minimumQuantityKg: '500',
        minimumBuyers: String(REQUIRED_BUYERS),
        deadline: '',
      });

      await loadData();
    } catch (err) {
      setError(
        err.response?.data?.message ||
        'Could not create demand pool.'
      );
    } finally {
      setBusy(false);
    }
  }

  async function reserveHarvest(event) {
    event.preventDefault();

    if (!isBuyer) {
      setError('Only buyers can reserve harvest.');
      return;
    }

    if (!selectedPool) return;
    if (buyerReservedPoolIds.includes(String(selectedPool._id))) { setError('You already reserved this pool. Please wait for the admin price lock.'); return; }

    if (
      !joinForm.quantityKg ||
      Number(joinForm.quantityKg) <= 0 ||
      !joinForm.deliveryHubId
    ) {
      setError('Enter a valid reservation quantity and choose a delivery destination hub.');
      return;
    }

    setBusy(true);
    setError('');
    setMessage('');

    try {
      // Buyer identity is obtained from the JWT on the backend.
      await axios.post(
        RESERVATION_API,
        {
          listingId: selectedPool.listing._id,
          quantityKg: Number(joinForm.quantityKg),
          demandPoolId: selectedPool._id,
          deliveryHubId: joinForm.deliveryHubId,
        },
        authConfig()
      );

      setBuyerReservedPoolIds(previous => [...new Set([...previous, String(selectedPool._id)])]);
      setMessage('Reservation Submitted – Waiting for Price Lock.');
      setSelectedPool(null);
      setReadiness(null);
      resetBuyerForm();

      await loadData();
    } catch (err) {
      setError(
        err.response?.data?.message ||
        'Could not create reservation.'
      );
    } finally {
      setBusy(false);
    }
  }

  async function checkReadiness(pool) {
    setSelectedPool(pool);
    setReadiness(null);
    setError('');
    setMessage('');

    try {
      const response = await axios.get(
        `${POOL_API}/${pool._id}/readiness`,
        authConfig()
      );

      setReadiness(response.data);
    } catch (err) {
      setError(
        err.response?.data?.message ||
        'Could not check price-lock conditions.'
      );
    }
  }

  async function confirmFarmer(pool) {
    if (!isFarmer) {
      setError('Only farmers can confirm harvest availability.');
      return;
    }

    setBusy(true);
    setError('');
    setMessage('');

    try {
      // The backend identifies the farmer from the JWT.
      await axios.post(
        `${CONFIRMATION_API}/${pool._id}/confirm-farmer`,
        {},
        authConfig()
      );

      setMessage('Farmer availability confirmed.');

      await loadData();
      await checkReadiness(pool);
    } catch (err) {
      setError(
        err.response?.data?.message ||
        'Could not confirm farmer availability.'
      );
    } finally {
      setBusy(false);
    }
  }

  async function lockPrice() {
    if (!isAdmin) {
      setError('Only admins can lock the pool price.');
      return;
    }

    if (!selectedPool) return;

    setBusy(true);
    setError('');
    setMessage('');

    try {
      await axios.post(
        `${PRICE_LOCK_API}/${selectedPool._id}/lock`,
        {},
        authConfig()
      );

      setMessage('Price locked successfully.');
      setReadiness(null);
      setSelectedPool(null);

      await loadData();
    } catch (err) {
      setError(
        err.response?.data?.message ||
        'Price could not be locked.'
      );

      try {
        const response = await axios.get(
          `${POOL_API}/${selectedPool._id}/readiness`,
          authConfig()
        );

        setReadiness(response.data);
      } catch {
        // Keep the original error visible.
      }
    } finally {
      setBusy(false);
    }
  }

  if (!user || !token) {
    return (
      <section className="dp-page">
        <div className="alert-error" role="alert">
          Your login session is missing. Please log out and log in again.
        </div>
      </section>
    );
  }

  if (!['FARMER', 'BUYER', 'ADMIN'].includes(role)) {
    return (
      <section className="dp-page">
        <div className="alert-error" role="alert">
          Your account does not have permission to access demand pools.
        </div>
      </section>
    );
  }

  return (
    <section className="dp-page">
      <header className="section-header">
        <div>
          <h1 className="page-title">{t('Demand Pools')}</h1>

          <p className="page-subtitle">
            Combine buyer reservations for an expected harvest; an admin performs the final price lock
            the shared price when all conditions are satisfied.
          </p>
        </div>

        {isFarmer && (
          <button
            className="btn btn-primary"
            onClick={() => {
              setTab('create');
              setSelectedPool(null);
              setReadiness(null);
              resetBuyerForm();
            }}
          >
            + Create New Pool
          </button>
        )}
      </header>

      {error && (
        <div className="alert-error" role="alert">
          {error}
        </div>
      )}

      {message && (
        <div className="dp-success" role="status">
          {message}
        </div>
      )}

      <nav className="dp-tabs">
        <button
          className={tab === 'all' ? 'active' : ''}
          onClick={() => setTab('all')}
        >
          {isFarmer ? 'My Pools' : 'All Pools'}
        </button>

        {isFarmer && (
          <button
            className={tab === 'create' ? 'active' : ''}
            onClick={() => setTab('create')}
          >
            + Create New Pool
          </button>
        )}
      </nav>

      {tab === 'create' && isFarmer && (
        <form className="card dp-form" onSubmit={createPool}>
          <h2>Create a Demand Pool</h2>

          <p className="page-subtitle">
            Choose a listing from your account. Buyers can reserve without Hub Inspection approval.
          </p>
          <button type="button" className="btn btn-outline" disabled={loading || busy} onClick={loadData}>
            {loading ? 'Loading listings…' : 'Refresh listings'}
          </button>
          {!loading && !error && !listings.length && (
            <p role="status">No available listings for this account. Listings already in an active pool are excluded.
              {' '}<a href="/farmer">Add a crop listing</a> using your signed-in farmer phone number.
            </p>
          )}


          <div className="form-grid">
            <label className="form-field">
              Crop listing

              <select
                disabled={loading || busy || !listings.length}
                required
                value={poolForm.listingId}
                onChange={event =>
                  handleListingChange(event.target.value)
                }
              >
                <option value="">{loading ? 'Loading listings…' : listings.length ? 'Select an available listing' : 'No available listings'}</option>

                {listings.map(listing => (
                  <option key={listing._id} value={listing._id}>
                    {listing.crop?.name || 'Crop'} — Grade {listing.grade}
                    {' · '}
                    {listing.available_kg} kg · {listing.listing_id} · {listing.hubReview}
                  </option>
                ))}
              </select>
            </label>

            <label className="form-field">
              Target price (BDT/kg)

              <input
                type="number"
                min="0.01"
                step="0.01"
                required
                value={poolForm.targetPriceBdt}
                onChange={event =>
                  setPoolForm(current => ({
                    ...current,
                    targetPriceBdt: event.target.value,
                  }))
                }
              />
            </label>

            <label className="form-field">
              Minimum combined quantity (kg)

              <input
                type="number"
                min="0.01"
                step="0.01"
                required
                value={poolForm.minimumQuantityKg}
                onChange={event =>
                  setPoolForm(current => ({
                    ...current,
                    minimumQuantityKg: event.target.value,
                  }))
                }
              />

              <small>Informational only; it does not block price locking.</small>
            </label>

            <label className="form-field">
              Minimum number of buyers

              <input
                type="number"
                value={REQUIRED_BUYERS}
                readOnly
              />

              <small>
                Three unique buyers OR zero available stock is required.
              </small>
            </label>

            <label className="form-field">
              Reservation deadline

              <input
                type="datetime-local"
                required
                min={new Date().toISOString().slice(0, 16)}
                value={poolForm.deadline}
                onChange={event =>
                  setPoolForm(current => ({
                    ...current,
                    deadline: event.target.value,
                  }))
                }
              />
            </label>
          </div>

          <p className="guidance-box">
            Buyers joining this pool must agree to its target price.
            The farmer must confirm harvest availability before price locking.
          </p>

          <div className="dp-actions">
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => setTab('all')}
            >
              Cancel
            </button>

            <button
              className="btn btn-primary"
              disabled={busy || loading || !poolForm.listingId}
            >
              {busy ? 'Creating...' : 'Create Pool'}
            </button>
          </div>
        </form>
      )}

      {tab === 'all' && (
        <>
          {loading ? (
            <div className="card">
              Loading demand pools...
            </div>
          ) : pools.length === 0 ? (
            <div className="card">
              {isFarmer
                ? 'You have not created any demand pools yet.'
                : 'No active demand pools found.'}
            </div>
          ) : (
            <div className="dp-pool-grid">
              {pools.map(pool => {
                const listing = pool.listing || {};

                return (
                  <article
                    className="card dp-pool-card"
                    key={pool._id}
                  >
                    <div className="dp-pool-head">
                      <div>
                        <span className="listing-id">
                          {pool.pool_id}
                        </span>

                        <h2>
                          {listing.crop?.name || 'Crop'}
                        </h2>
                      </div>

                      <span
                        className={`dp-status ${pool.status.toLowerCase()}`}
                      >
                        {pool.status.replaceAll('_', ' ')}
                      </span>
                    </div>

                    <div className="dp-facts">
                      <span>
                        Farmer
                        <strong>
                          {listing.farmer?.name || '—'}
                        </strong>
                      </span>

                      <span>
                        Grade
                        <strong>{listing.grade || '—'}</strong>
                      </span>

                      <span>
                        Reserved quantity
                        <strong>
                          {pool.total_quantity_kg || 0} / {pool.minimum_quantity_kg} kg
                        </strong>
                      </span>

                      <span>
                        Buyers
                        <strong>
                          {pool.total_buyers || 0} / {REQUIRED_BUYERS}
                        </strong>
                      </span>

                      <span>
                        Target price
                        <strong>
                          {taka(pool.target_price_bdt)}/kg
                        </strong>
                      </span>

                      <span>
                        Available listing quantity
                        <strong>
                          {listing.available_kg ?? '—'} kg
                        </strong>
                      </span>

                      <span>
                        Collection hub
                        <strong>
                          {listing.hub?.name || '—'}
                        </strong>
                      </span>

                      <span>
                        Deadline
                        <strong>
                          {formatDate(pool.deadline)}
                        </strong>
                      </span>

                      <span>
                        Farmer confirmation
                        <strong>
                          {pool.farmer_confirmed
                            ? 'Confirmed'
                            : 'Pending'}
                        </strong>
                      </span>
                    </div>

                    <div className="dp-actions">
                      {isBuyer && pool.status === 'OPEN' && (
                        <button
                          className="btn btn-primary"
                          disabled={busy || buyerReservedPoolIds.includes(String(pool._id))}
                          onClick={() => {
                            setSelectedPool(pool);
                            setReadiness(null);
                            resetBuyerForm();
                            setError('');
                            setMessage('');
                          }}
                        >
                          {buyerReservedPoolIds.includes(String(pool._id)) ? (pool.status === 'PRICE_LOCKED' ? t('Price Locked') : t('Waiting for admin price lock')) : t('Reserve Harvest')}
                        </button>
                      )}

                      {isFarmer &&
                        ['OPEN', 'READY_TO_LOCK'].includes(pool.status) && (
                          <button
                            className="btn btn-outline"
                            disabled={busy || pool.farmer_confirmed}
                            onClick={() => confirmFarmer(pool)}
                          >
                            {pool.farmer_confirmed
                              ? 'Farmer Confirmed'
                              : 'Confirm Farmer Availability'}
                          </button>
                        )}

                      <button
                        className="btn btn-outline"
                        onClick={() => checkReadiness(pool)}
                      >
                        Price Lock Status
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {selectedPool && !readiness && isBuyer && (
        <div className="dp-reserve-overlay" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !busy) {
            setSelectedPool(null);
            resetBuyerForm();
          }
        }}>
        <form
          className="card dp-form dp-reserve-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reserve-harvest-title"
          onSubmit={reserveHarvest}
        >
          <h2 id="reserve-harvest-title">Reserve Expected Harvest</h2>

          <p>
            {selectedPool.listing?.crop?.name || 'Crop'}
            {' · '}
            {selectedPool.pool_id}
          </p>

          <div className="form-grid">
            <div className="form-field">
              <label>Logged-in buyer</label>

              <div className="guidance-box">
                <strong>{user.name}</strong>
                <br />
                Buyer ID: {user.user_id}
                <br />
                District: {user.district || 'Not provided'}
              </div>
            </div>

            <label className="form-field">
              Reservation quantity (kg)

              <input
                type="number"
                min="0.01"
                step="0.01"
                max={selectedPool.listing?.available_kg}
                required
                value={joinForm.quantityKg}
                onChange={event =>
                  setJoinForm(current => ({
                    ...current,
                    quantityKg: event.target.value,
                  }))
                }
              />

              <small>
                Available: {selectedPool.listing?.available_kg ?? 0} kg
              </small>
            </label>

            <label className="form-field">
              Delivery destination hub
              <select
                required
                value={joinForm.deliveryHubId}
                onChange={event => setJoinForm(current => ({
                  ...current,
                  deliveryHubId: event.target.value,
                }))}
              >
                <option value="">Choose receiving hub</option>
                {deliveryHubs.map(hub => (
                  <option key={hub._id} value={hub._id}>
                    {hub.name} — {hub.district}
                  </option>
                ))}
              </select>
              <small>The crop's collection hub is the delivery origin.</small>
            </label>
          </div>

          <p className="guidance-box">
            Target price: {taka(selectedPool.target_price_bdt)}/kg.
            Your reservation will use this pool's target price.
          </p>

          <div className="dp-actions">
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                setSelectedPool(null);
                setReadiness(null);
                resetBuyerForm();
                setError('');
                setMessage('');
              }}
            >
              Cancel
            </button>

            <button
              className="btn btn-primary"
              disabled={busy}
            >
              {busy ? 'Submitting...' : 'Confirm Reservation'}
            </button>
          </div>
        </form>
        </div>
      )}

      {readiness && (
        <div className="dp-reserve-overlay dp-price-lock-overlay" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) {
            setReadiness(null);
            setSelectedPool(null);
          }
        }}>
          <section className="card dp-form dp-reserve-modal dp-price-lock-modal" role="dialog" aria-modal="true" aria-labelledby="price-lock-title">
            <div className="dp-lock-title">
              <div>
                <h2 id="price-lock-title">Price Lock Status</h2>
                <p>{readiness.pool?.pool_id} · {readiness.pool?.status}</p>
              </div>
            </div>

            <div className="dp-checks">
              {Object.entries(readiness.conditions || {}).map(([key, met]) => (
                <div className="dp-check" key={key}>
                  <span className={met ? 'check-icon met' : 'check-icon'}>
                    {met ? '✓' : '×'}
                  </span>
                  <div>
                    <strong>{conditionLabels[key] || key.replace(/([A-Z])/g, ' $1')}</strong>
                    <small>{key === 'minimumQuantityReached' ? 'Informational only' : met ? 'Satisfied' : 'Not satisfied'}</small>
                  </div>
                </div>
              ))}
            </div>

            <p className="guidance-box">
              {readiness.readyForPriceLock
                ? 'All mandatory conditions are satisfied. An administrator can now perform the final price lock.'
                : 'Price locking is not available until all mandatory conditions are satisfied.'}
            </p>

            <div className="dp-actions">
              <button className="btn btn-outline" onClick={() => {
                setReadiness(null);
                setSelectedPool(null);
              }}>Close</button>

              {isAdmin && (
                <button className="btn btn-primary" disabled={!readiness.readyForPriceLock || busy} onClick={lockPrice}>
                  {busy ? 'Locking...' : 'Admin: Lock Price'}
                </button>
              )}
            </div>
          </section>
        </div>
      )}
    </section>
  );
}