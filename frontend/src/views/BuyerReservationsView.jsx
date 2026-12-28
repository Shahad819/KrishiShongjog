
import { useLanguage } from '../i18n';
import { useState } from 'react';
import axios from 'axios';
import './demand-pools.css';

const API = '/api/v1/buyer-reservations';
const BUYER_LOOKUP_API = '/api/v1/buyers/check';

const date = value =>
  value ? new Date(value).toLocaleDateString() : '—';

const taka = value =>
  `BDT ${Number(value || 0).toLocaleString('en-BD')}`;

export default function BuyerReservationsView() {
  const { t } = useLanguage();
  const user=JSON.parse(localStorage.getItem('shashyaSetuUser')||'null');
  const [buyerPhone, setBuyerPhone] = useState(user?.role==='BUYER'?user.phone:'');
  const [foundBuyer, setFoundBuyer] = useState(null);

  const [reservations, setReservations] = useState([]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const [checkingBuyer, setCheckingBuyer] = useState(false);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  // Find the registered buyer using their mobile number.
  async function findBuyer() {
    if (!buyerPhone.trim()) {
      setError('Enter your registered mobile number.');
      return;
    }

    setCheckingBuyer(true);
    setError('');
    setMessage('');
    setFoundBuyer(null);
    setReservations([]);
    setSearched(false);

    try {
      const response = await axios.get(
        `${BUYER_LOOKUP_API}/${encodeURIComponent(buyerPhone.trim())}`
      );

      if (!response.data.registered || !response.data.data?._id) {
        setError('No registered buyer found with this mobile number.');
        return;
      }

      setFoundBuyer(response.data.data);
      setMessage('Buyer found. You can now view your reservations.');
    } catch (err) {
      setError(
        err.response?.data?.message ||
        'Could not find buyer. Check the mobile number and try again.'
      );
    } finally {
      setCheckingBuyer(false);
    }
  }

  // Load reservations using the buyer's MongoDB ID internally.
  async function loadReservations(event) {
    if (event) event.preventDefault();

    if (!foundBuyer?._id) {
      setError('Find your registered buyer account first.');
      return;
    }

    setLoading(true);
    setError('');
    setMessage('');
    setSearched(true);

    try {
      const response = await axios.get(
        `${API}/buyer/${encodeURIComponent(foundBuyer._id)}`
      );

      setReservations(response.data.reservations || []);

      if ((response.data.reservations || []).length === 0) {
        setMessage('No reservations found for this buyer.');
      }
    } catch (err) {
      setReservations([]);
      setError(
        err.response?.data?.message ||
        'Could not load reservations. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  }

  // Clear the previous buyer whenever the phone number changes.
  function handlePhoneChange(event) {
    setBuyerPhone(event.target.value);
    setFoundBuyer(null);
    setReservations([]);
    setError('');
    setMessage('');
    setSearched(false);
  }

  return (
    <section className="dp-page">
      <header className="section-header">
        <div>
          <h1 className="page-title">{t('My Reservations')}</h1>
          <p className="page-subtitle">
            Review reserved harvest quantities, agreed prices,
            and demand-pool price-lock status.
          </p>
        </div>
      </header>

      <form className="card dp-form" onSubmit={loadReservations}>
        <h2>{t('Find Buyer Reservations')}</h2>

        <div className="form-grid">
          <label className="form-field">
            Registered buyer mobile number
            <input
              type="tel"
              required
              readOnly={user?.role==='BUYER'} value={buyerPhone}
              onChange={handlePhoneChange}
              placeholder="Enter your registered mobile number"
            />
          </label>
        </div>

        <div className="dp-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={findBuyer}
            disabled={checkingBuyer || loading}
          >
            {checkingBuyer ? 'Finding Buyer...' : 'Find Buyer'}
          </button>

          <button
            type="submit"
            className="btn btn-primary"
            disabled={!foundBuyer?._id || loading || checkingBuyer}
          >
            {loading ? 'Loading...' : 'View My Reservations'}
          </button>
        </div>

        {foundBuyer && (
          <div className="dp-success" role="status">
            <strong>Registered buyer found</strong>
            <p>Name: {foundBuyer.name}</p>
            <p>Buyer ID: {foundBuyer.user_id}</p>
            <p>Mobile: {foundBuyer.phone}</p>
            <p>District: {foundBuyer.district || '—'}</p>
          </div>
        )}
      </form>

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

      {loading && (
        <div className="card">Loading reservations...</div>
      )}

      {!loading && searched && reservations.length > 0 && (
        <div className="dp-pool-grid">
          {reservations.map(reservation => {
            const listing = reservation.listing || {};
            const pool = reservation.demand_pool || {};

            const locked = pool.status === 'PRICE_LOCKED';

            return (
              <article
                className="card dp-pool-card"
                key={reservation._id}
              >
                <div className="dp-pool-head">
                  <div>
                    <span className="listing-id">
                      {pool.pool_id || 'Individual Reservation'}
                    </span>

                    <h2>{listing.crop?.name || 'Expected Harvest'}</h2>
                  </div>

                  <span
                    className={`dp-status ${
                      (pool.status || reservation.status || 'open')
                        .toLowerCase()
                    }`}
                  >
                    {pool._id
                      ? (pool.status === 'PRICE_LOCKED' ? t('Price Locked') : t('Waiting for admin price lock'))
                      : reservation.status}
                  </span>
                </div>

                <div className="dp-facts">
                  <span>
                    Reservation status
                    <strong>{reservation.status}</strong>
                  </span>

                  <span>
                    Reserved quantity
                    <strong>{reservation.quantity_kg} kg</strong>
                  </span>

                  <span>
                    Agreed price
                    <strong>
                      {taka(reservation.price_per_kg_bdt)}/kg
                    </strong>
                  </span>

                  <span>
                    Locked price
                    <strong>
                      {locked
                        ? `${taka(pool.target_price_bdt)}/kg`
                        : 'Not locked yet'}
                    </strong>
                  </span>

                  <span>
                    Farmer
                    <strong>{listing.farmer?.name || '—'}</strong>
                  </span>

                  <span>
                    Crop grade
                    <strong>{listing.grade || '—'}</strong>
                  </span>

                  <span>
                    Collection hub
                    <strong>{listing.hub?.name || '—'}</strong>
                  </span>
                  <span>
                    Delivery destination
                    <strong>{reservation.delivery_hub?.name || 'Not selected'}</strong>
                  </span>

                  <span>
                    Harvest date
                    <strong>{date(listing.harvest_date)}</strong>
                  </span>

                  <span>
                    Farmer availability
                    <strong>
                      {pool.farmer_confirmed
                        ? 'Confirmed'
                        : pool._id
                          ? 'Pending'
                          : '—'}
                    </strong>
                  </span>

                  <span>
                    Pool deadline
                    <strong>{date(pool.deadline)}</strong>
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
