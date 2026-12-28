
import { useEffect, useState, useCallback } from 'react';
import axios from 'axios';
import './farmer-notification.css';

const API_BASE = '/api/v1';

function formatDate(date) {
  if (!date) return 'Not available';

  const parsedDate = new Date(date);

  if (Number.isNaN(parsedDate.getTime())) return 'Not available';

  return parsedDate.toLocaleString();
}

function getStatusLabel(status) {
  const labels = {
    OPEN: 'Open',
    READY_TO_LOCK: 'Ready to lock',
    PRICE_LOCKED: 'Price locked',
    EXPIRED: 'Expired',
    CANCELLED: 'Cancelled',
  };

  return labels[status] || status || 'Unknown';
}

function getStoredUser() {
  try {
    return JSON.parse(localStorage.getItem('shashyaSetuUser') || 'null');
  } catch {
    return null;
  }
}

export default function FarmerNotification() {
  const [user] = useState(getStoredUser);
  const farmer = user?.role === 'FARMER' ? user : null;

  const [pools, setPools] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [lastUpdated, setLastUpdated] = useState(null);

  const authConfig = useCallback(() => ({
    headers: {
      Authorization: `Bearer ${user?.token}`,
    },
  }), [user]);

  const loadPortalData = useCallback(async () => {
    if (!farmer?._id || !user?.token) {
      setError('Please log in again to access your notifications.');
      return;
    }

    try {
      setLoading(true);

      const [poolResponse, notificationResponse] = await Promise.all([
        axios.get(
          `${API_BASE}/buyer-demand-pools`,
          authConfig()
        ),
        axios.get(
          `${API_BASE}/notifications/farmer/me`,
          authConfig()
        ),
      ]);

      setPools(poolResponse.data.pools || []);
      setNotifications(notificationResponse.data.notifications || []);
      setLastUpdated(new Date());
      setError('');
    } catch (err) {
      console.error('Farmer portal loading error:', err);

      setError(
        err.response?.data?.message ||
        'Could not load demand pools or notifications.'
      );
    } finally {
      setLoading(false);
    }
  }, [farmer?._id, user?.token, authConfig]);

  useEffect(() => {
    loadPortalData();
  }, [loadPortalData]);

  // Refresh demand pools and notifications every 10 seconds.
  useEffect(() => {
    if (!farmer?._id || !user?.token) return;

    const intervalId = setInterval(() => {
      loadPortalData();
    }, 10000);

    return () => clearInterval(intervalId);
  }, [farmer?._id, user?.token, loadPortalData]);

  const confirmDirectReservation = async (notification) => {
    if (!notification.related_reservation) return;
    try {
      await axios.post(
        `${API_BASE}/buyer-reservations/${notification.related_reservation}/confirm`,
        {},
        authConfig()
      );
      await markAsRead(notification._id);
      await loadPortalData();
    } catch (err) {
      setError(
        err.response?.data?.message ||
        'Could not confirm this reservation.'
      );
    }
  };

  const markAsRead = async (notificationId) => {
    try {
      await axios.patch(
        `${API_BASE}/notifications/${notificationId}/read`,
        {},
        authConfig()
      );

      setNotifications(previous =>
        previous.map(notification =>
          notification._id === notificationId
            ? { ...notification, isRead: true }
            : notification
        )
      );
    } catch (err) {
      console.error('Mark notification as read error:', err);

      setError(
        err.response?.data?.message ||
        'Could not mark notification as read.'
      );
    }
  };

  const activePools = pools.length;

  const openPools = pools.filter(
    pool => pool.status === 'OPEN'
  ).length;

  const lockedPools = pools.filter(
    pool => pool.status === 'PRICE_LOCKED'
  ).length;

  const unreadCount = notifications.filter(
    notification => !notification.isRead
  ).length;

  if (!user || !user.token) {
    return (
      <div className="farmer-notification-page">
        <div className="fn-login-card">
          <h2>Login Required</h2>
          <p>Please log in through the main website to view your notifications.</p>
        </div>
      </div>
    );
  }

  if (!farmer) {
    return (
      <div className="farmer-notification-page">
        <div className="fn-login-card">
          <h2>Farmer Access Only</h2>
          <p>This notification dashboard is available to farmer accounts.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="farmer-notification-page">
      <div className="fn-header">
        <div>
          <h1>Farmer Dashboard</h1>
          <p>
            Monitor your demand pools and receive important updates.
          </p>
        </div>
      </div>

      <div className="fn-welcome">
        <div>
          <h2>Welcome, {farmer.name}</h2>
          <p>
            {farmer.district || 'District not available'}
            {' '}| {farmer.phone}
          </p>
        </div>
      </div>

      {error && <p className="fn-error">{error}</p>}

      <div className="fn-summary-grid">
        <div className="fn-summary-card">
          <span>Active Demand Pools</span>
          <strong>{activePools}</strong>
        </div>

        <div className="fn-summary-card">
          <span>Open Pools</span>
          <strong>{openPools}</strong>
        </div>

        <div className="fn-summary-card">
          <span>Price Locked</span>
          <strong>{lockedPools}</strong>
        </div>

        <div className="fn-summary-card">
          <span>Unread Notifications</span>
          <strong>{unreadCount}</strong>
        </div>
      </div>

      <section className="fn-section">
        <div className="fn-section-heading">
          <div>
            <h2>My Demand Pool Status</h2>
            <p>Demand pools connected to your crop listings.</p>
          </div>

          <button
            className="fn-refresh"
            onClick={loadPortalData}
            disabled={loading}
          >
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>

        {pools.length === 0 ? (
          <div className="fn-empty">
            No active demand pools are currently connected to your crop listings.
          </div>
        ) : (
          <div className="fn-pool-grid">
            {pools.map(pool => {
              const listing = pool.listing || {};
              const crop = listing.crop || {};
              const hub = listing.hub || {};

              return (
                <article className="fn-pool-card" key={pool._id}>
                  <div className="fn-pool-title">
                    <div>
                      <h3>{crop.name || 'Crop'}</h3>
                      <small>
                        Pool ID: {pool.pool_id || pool._id}
                      </small>
                    </div>

                    <span
                      className={`fn-status fn-status-${(
                        pool.status || 'unknown'
                      ).toLowerCase()}`}
                    >
                      {getStatusLabel(pool.status)}
                    </span>
                  </div>

                  <div className="fn-pool-details">
                    <p>
                      <span>Collection Hub</span>
                      <strong>{hub.name || 'Not specified'}</strong>
                    </p>

                    <p>
                      <span>Target Price</span>
                      <strong>
                        BDT {pool.target_price_bdt ?? 'N/A'} / kg
                      </strong>
                    </p>

                    <p>
                      <span>Reserved Quantity</span>
                      <strong>{pool.total_quantity_kg ?? 0} kg</strong>
                    </p>

                    <p>
                      <span>Minimum Quantity</span>
                      <strong>{pool.minimum_quantity_kg ?? 0} kg</strong>
                    </p>

                    <p>
                      <span>Buyers Joined</span>
                      <strong>
                        {pool.total_buyers ?? 0} / {pool.minimum_buyers ?? 3}
                      </strong>
                    </p>

                    <p>
                      <span>Farmer Confirmation</span>
                      <strong>
                        {pool.farmer_confirmed ? 'Confirmed' : 'Pending'}
                      </strong>
                    </p>

                    <p>
                      <span>Deadline</span>
                      <strong>{formatDate(pool.deadline)}</strong>
                    </p>

                    {pool.price_locked_at && (
                      <p>
                        <span>Price Locked At</span>
                        <strong>{formatDate(pool.price_locked_at)}</strong>
                      </p>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="fn-section">
        <div className="fn-section-heading">
          <div>
            <h2>Notifications</h2>
            <p>
              Updates about reservations, farmer confirmations and price locking.
            </p>
          </div>

          <span className="fn-unread-count">
            {unreadCount} unread
          </span>
        </div>

        {notifications.length === 0 ? (
          <div className="fn-empty">
            No notifications yet. You will see updates here when activity
            occurs on your demand pools.
          </div>
        ) : (
          <div className="fn-notification-list">
            {notifications.map(notification => (
              <article
                className={`fn-notification ${
                  notification.isRead ? 'is-read' : 'is-unread'
                } ${notification.type === 'WEATHER_EMERGENCY' ? 'fn-weather-emergency' : ''}`}
                key={notification._id}
              >
                <div className="fn-notification-content">
                  <div className="fn-notification-title">
                    <h3>{notification.title}</h3>

                    {!notification.isRead && (
                      <span className="fn-new-label">NEW</span>
                    )}
                  </div>

                  <p>{notification.message}</p>
                  {notification.type === 'WEATHER_EMERGENCY' && <small className="fn-weather-meta">{notification.severity || 'ADVISORY'} · {notification.hazard || 'Weather risk'} · {notification.district || ''}</small>}

                  <small>{formatDate(notification.createdAt)}</small>
                </div>

                <div className="fn-notification-actions">
                  {notification.related_reservation && !notification.related_pool && (
                    <button
                      onClick={() => confirmDirectReservation(notification)}
                    >
                      Confirm reservation
                    </button>
                  )}
                  {!notification.isRead && (
                    <button
                      onClick={() => markAsRead(notification._id)}
                    >
                      Mark as read
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <p className="fn-last-updated">
        Last updated: {lastUpdated
          ? lastUpdated.toLocaleTimeString()
          : 'Loading...'}
        {' '}| Automatically refreshes every 10 seconds.
      </p>
    </div>
  );
}
