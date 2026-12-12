import { useState } from 'react';
import axios from 'axios';
import './BasicPhoneServices.css';

const API_BASE = '/api/v1';

export default function BasicPhoneServices({
  farmer = null,
  hasNotification = false,
  onLogin = () => {},
  onRegister = () => {},
  onListCrops = () => {},
  onUnitConversion = () => {},
  onNotifications = () => {},
  onDemandPools = () => {},
  onLogout = () => {},
}) {
  const [page, setPage] = useState('home');
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);

  const cleanPhone = (value) =>
    String(value)
      .replace(/[০-৯]/g, (digit) =>
        String('০১২৩৪৫৬৭৮৯'.indexOf(digit))
      )
      .replace(/[\s-]/g, '');

  const handleLogin = async (event) => {
    event.preventDefault();

    const mobile = cleanPhone(phone);

    if (!/^01[0-9]{9}$/.test(mobile)) {
      setMessage('সঠিক ১১ সংখ্যার মোবাইল নম্বর লিখুন।');
      return;
    }

    try {
      setLoading(true);
      setMessage('আপনার নম্বর যাচাই করা হচ্ছে...');

      const response = await axios.get(
        `${API_BASE}/farmers/check/${encodeURIComponent(mobile)}`
      );

      const farmerData = response.data.data;

      if (!farmerData || farmerData.role !== 'FARMER') {
        setMessage('এই নম্বরের কৃষক অ্যাকাউন্ট পাওয়া যায়নি।');
        return;
      }

      setPhone('');
      setMessage('');
      setPage('home');
      onLogin(farmerData);
    } catch (error) {
      if (error.response?.status === 404) {
        setMessage(
          'এই নম্বরে কোনো নিবন্ধন পাওয়া যায়নি। আগে নিবন্ধন করুন।'
        );
      } else {
        setMessage(
          error.response?.data?.message ||
          'সার্ভারের সাথে যোগাযোগ করা যায়নি। আবার চেষ্টা করুন।'
        );
      }
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    setPhone('');
    setMessage('');
    setPage('home');
    onLogout();
  };

  const openLogin = () => {
    setPhone('');
    setMessage('');
    setPage('login');
  };

  const goHome = () => {
    setPhone('');
    setMessage('');
    setPage('home');
  };

  return (
    <div className="basic-phone-services">
      {page === 'home' && (
        <>
          <div className="services-status">
            Network ●●●● Battery ▰
          </div>

          <h3>SHASHYASETU</h3>

          {farmer ? (
            <>
              <p>স্বাগতম, {farmer.name}!</p>
              <p className="services-menu-title">প্রধান মেনু</p>

              <button
                type="button"
                className="services-option"
                onClick={onListCrops}
              >
                1. ফসলের তালিকা
              </button>

              <button
                type="button"
                className="services-option"
                onClick={onUnitConversion}
              >
                2. একক রূপান্তর
              </button>

              <button
                type="button"
                className="services-option"
                onClick={onNotifications}
              >
                3. আমার নোটিফিকেশন
                {hasNotification ? ' ●' : ''}
              </button>

              <button
                type="button"
                className="services-option"
                onClick={onDemandPools}
              >
                4. আমার ডিমান্ড পুল
              </button>

              <button
                type="button"
                className="services-option logout-option"
                onClick={handleLogout}
              >
                5. লগ আউট
              </button>
            </>
          ) : (
            <>
              <p>স্বাগতম!</p>
              <p className="services-menu-title">প্রধান মেনু</p>

              <button
                type="button"
                className="services-option"
                onClick={onRegister}
              >
                1. কৃষক নিবন্ধন
              </button>

              <button
                type="button"
                className="services-option"
                onClick={onUnitConversion}
              >
                2. একক রূপান্তর
              </button>

              <button
                type="button"
                className="services-option login-option"
                onClick={openLogin}
              >
                3. লগ ইন
              </button>

              {hasNotification && (
                <div className="notification-home-alert">
                  ● নতুন নোটিফিকেশন এসেছে!
                  <small>বিস্তারিত দেখতে লগ ইন করুন।</small>
                </div>
              )}
            </>
          )}
        </>
      )}

      {page === 'login' && (
        <>
          <div className="services-status">
            SHASHYASETU / LOGIN
          </div>

          <h3>কৃষক লগ ইন</h3>

          <p>আপনার নিবন্ধিত মোবাইল নম্বর লিখুন।</p>

          <form onSubmit={handleLogin}>
            <input
              type="tel"
              value={phone}
              onChange={(event) => {
                setPhone(cleanPhone(event.target.value));
                setMessage('');
              }}
              placeholder="01XXXXXXXXX"
              maxLength={11}
              autoComplete="tel"
              disabled={loading}
            />

            <button
              type="submit"
              className="services-submit"
              disabled={loading}
            >
              {loading ? 'যাচাই হচ্ছে...' : 'লগ ইন'}
            </button>
          </form>

          {message && (
            <p className="services-message">{message}</p>
          )}

          <button
            type="button"
            className="services-back"
            onClick={goHome}
          >
            ফিরে যান
          </button>
        </>
      )}
    </div>
  );
}