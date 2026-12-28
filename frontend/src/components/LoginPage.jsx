
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';

import './LoginPage.css';

const API_BASE = '/api/v1';

export default function LoginPage() {
  const navigate = useNavigate();

  const [phone, setPhone] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async (event) => {
    event.preventDefault();
    setError('');

    const cleanPhone = phone.trim();

    if (!cleanPhone) {
      setError('Please enter your registered mobile number.');
      return;
    }

    try {
      setLoading(true);

      const response = await axios.post(
        `${API_BASE}/auth/login`,
        { phone: cleanPhone }
      );

      // Store user information together with the JWT token.
      const user = {
        ...response.data.data,
        token: response.data.token,
      };

      localStorage.setItem(
        'shashyaSetuUser',
        JSON.stringify(user)
      );

      const receipt=new URLSearchParams(window.location.search).get('receipt');
      if(/^[a-f0-9]{24}$/.test(receipt)) return navigate('/receipts/'+receipt,{replace:true});
      if (user.role === 'HUB_MANAGER') navigate('/hub-dashboard',{replace:true});
      else if (user.role === 'FARMER') {
        navigate('/farmer-dashboard', { replace: true });
      } else if (user.role === 'BUYER') {
        navigate('/buyer-dashboard', { replace: true });
      } else if (user.role === 'ADMIN') {
        navigate('/admin-dashboard', { replace: true });
      } else {
        setError('This account does not have dashboard access.');
      }

    } catch (err) {
      setError(
        err.response?.data?.message ||
        'Unable to login. Please check your connection and try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-card">

        <div className="login-brand">
          <h1>
            Shashya<span>Setu BD</span>
          </h1>
          <p>Connecting Farmers and Buyers</p>
        </div>

        <div className="login-heading">
          <h2>Welcome Back!</h2>
          <p>Login using your registered mobile number.</p>
        </div>

        <form onSubmit={handleLogin} className="login-form">

          <label htmlFor="login-phone">
            Mobile Number
          </label>

          <input
            id="login-phone"
            type="tel"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            placeholder="Enter your registered mobile number"
            autoComplete="tel"
          />

          {error && (
            <div className="login-error">
              {error}
            </div>
          )}

          <button type="submit" disabled={loading}>
            {loading ? 'Logging in...' : 'Login'}
          </button>

        </form>

        <div className="signup-prompt">
          <span>Don't have an account?</span>

          <button
            type="button"
            onClick={() => navigate('/signup')}
          >
            Sign Up
          </button>
        </div>

        {/* Basic Phone Simulator - Separate Page */}
        <div className="phone-simulator-section">

          <div className="phone-simulator-info">
            <div className="phone-simulator-icon">📱</div>

            <div className="phone-simulator-text">
              <h3>Basic Phone Simulator</h3>
              <p>
                Access ShashyaSetu through a basic mobile phone experience.
              </p>
            </div>
          </div>

          <button
            type="button"
            className="phone-toggle-button"
            onClick={() => navigate('/basic-phone')}
          >
            Open Basic Phone Simulator →
          </button>

        </div>

      </div>
    </div>
  );
}
