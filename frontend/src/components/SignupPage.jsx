
import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import axios from 'axios';

const API_BASE = '/api/v1';

const EMPTY_FORM = {
  name: '',
  phone: '',
  district: '',
  village: '',
};

const toEnglishDigits = (value) =>
  String(value ?? '').replace(/[০-৯]/g, (digit) =>
    String('০১২৩৪৫৬৭৮৯'.indexOf(digit))
  );

export default function SignupPage() {
  const navigate = useNavigate();

  const [role, setRole] = useState('FARMER');
  const [form, setForm] = useState(EMPTY_FORM);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  function handleChange(event) {
    const { name, value } = event.target;

    setForm((previous) => ({
      ...previous,
      [name]: value,
    }));

    setError('');
    setSuccess('');
  }

  async function handleSubmit(event) {
    event.preventDefault();

    setError('');
    setSuccess('');

    const phone = toEnglishDigits(form.phone).replace(/[\s-]/g, '');
    const name = form.name.trim();
    const district = form.district.trim();
    const village = form.village.trim();

    if (!name || !phone || !district) {
      setError('Please fill in your name, phone number and district.');
      return;
    }

    if (!/^01[0-9]{9}$/.test(phone)) {
      setError('Enter a valid 11-digit Bangladesh mobile number.');
      return;
    }

    const endpoint =
      role === 'FARMER'
        ? `${API_BASE}/farmers/register`
        : `${API_BASE}/buyers/register`;

    const payload = {
      name,
      phone,
      district,
    };

    if (role === 'FARMER') {
      payload.village = village;
      payload.registration_method = 'TYPED';
    }

    setLoading(true);

    try {
      const response = await axios.post(endpoint, payload);

      const registeredUser = response.data.data;

      setSuccess(
        `${role === 'FARMER' ? 'Farmer' : 'Buyer'} account created successfully! ` +
        `Your User ID is ${registeredUser.user_id}. You can now log in.`
      );

      setForm(EMPTY_FORM);
    } catch (err) {
      setError(
        err.response?.data?.message ||
        err.message ||
        'Registration failed. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="page-container">
      <div className="card" style={{ maxWidth: '600px', margin: '2rem auto' }}>
        <h1 className="page-title">Create Your Account</h1>

        <p className="page-subtitle">
          Join ShashyaSetu BD as a farmer or buyer.
        </p>

        {error && (
          <div className="alert-error" style={{ marginTop: '1rem' }}>
            {error}
          </div>
        )}

        {success ? (
          <div style={{ marginTop: '1.5rem' }}>
            <div className="guidance-box">{success}</div>

            <button
              type="button"
              className="btn btn-primary"
              style={{ marginTop: '1rem' }}
              onClick={() => navigate('/login')}
            >
              Go to Login
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <div className="form-field" style={{ marginTop: '1.5rem' }}>
              <label>Register As</label>

              <select
                value={role}
                onChange={(event) => {
                  setRole(event.target.value);
                  setError('');
                }}
                disabled={loading}
              >
                <option value="FARMER">Farmer</option>
                <option value="BUYER">Buyer</option>
              </select>
            </div>

            <div className="form-field" style={{ marginTop: '1rem' }}>
              <label>Full Name</label>
              <input
                type="text"
                name="name"
                value={form.name}
                onChange={handleChange}
                placeholder="Enter your full name"
                required
                disabled={loading}
              />
            </div>

            <div className="form-field" style={{ marginTop: '1rem' }}>
              <label>Mobile Number</label>
              <input
                type="tel"
                name="phone"
                value={form.phone}
                onChange={handleChange}
                placeholder="01XXXXXXXXX"
                required
                disabled={loading}
              />
            </div>

            <div className="form-field" style={{ marginTop: '1rem' }}>
              <label>District</label>
              <input
                type="text"
                name="district"
                value={form.district}
                onChange={handleChange}
                placeholder="Enter your district"
                required
                disabled={loading}
              />
            </div>

            {role === 'FARMER' && (
              <div className="form-field" style={{ marginTop: '1rem' }}>
                <label>Village (Optional)</label>
                <input
                  type="text"
                  name="village"
                  value={form.village}
                  onChange={handleChange}
                  placeholder="Enter your village"
                  disabled={loading}
                />
              </div>
            )}

            <button
              type="submit"
              className="btn btn-primary"
              disabled={loading}
              style={{ marginTop: '1.5rem', width: '100%' }}
            >
              {loading ? 'Creating Account...' : 'Create Account'}
            </button>
          </form>
        )}

        <p style={{ marginTop: '1.5rem', textAlign: 'center' }}>
          Already have an account? <Link to="/login">Login</Link>
        </p>
      </div>
    </div>
  );
}
