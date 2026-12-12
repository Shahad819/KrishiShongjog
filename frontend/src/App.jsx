
import { useEffect, useState } from 'react';
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  useLocation,
} from 'react-router-dom';
import axios from 'axios';

import BasicPhone from './components/BasicPhone';
import Dashboard from './components/Dashboard';

import LoginPage from './components/LoginPage';
import BasicPhonePage from './components/BasicPhonePage';
import FarmerView from './views/FarmerView';
import MarketplaceView from './views/MarketplaceView';
import DemandPoolsView from './views/DemandPoolsView';
import BuyerReservationsView from './views/BuyerReservationsView';
import FarmerNotification from './views/FarmerNotification';
import { BatchQueue, BatchDetail } from './views/BatchViews';
import SignupPage from './components/SignupPage';
const API_BASE = '/api/v1';

function PlaceholderView({ title, moduleCode }) {
  return (
    <div className="card">
      <h2 style={{ marginBottom: '0.5rem' }}>{title}</h2>
      <p style={{ color: 'var(--text-muted)' }}>
        Assigned to Member 2 ({moduleCode}). Ready to build with MongoDB + Strict MVC.
      </p>
    </div>
  );
}

function getCurrentUser() {
  try {
    return JSON.parse(localStorage.getItem('shashyaSetuUser') || 'null');
  } catch {
    return null;
  }
}

function RoleRoute({ allowedRole, children }) {
  const user = getCurrentUser();

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (user.role !== allowedRole) {
    const correctDashboard = {
      FARMER: '/farmer-dashboard',
      BUYER: '/buyer-dashboard',
      ADMIN: '/admin-dashboard',
    };

    return <Navigate to={correctDashboard[user.role] || '/login'} replace />;
  }

  return children;
}

function AppContent() {
  const [health, setHealth] = useState({ status: 'checking' });
  const location = useLocation();

  useEffect(() => {
    axios
      .get(`${API_BASE}/health`)
      .then((res) => setHealth(res.data))
      .catch(() => setHealth({ status: 'offline' }));
  }, []);

  const isLoginOrSignup =
    location.pathname === '/login' ||
    location.pathname === '/signup';

  return (
    <>
            <main
        className={
          location.pathname === '/login' ||
          location.pathname === '/signup' ||
          location.pathname === '/basic-phone' ||
          location.pathname.endsWith('-dashboard')
            ? ''
            : 'page-container'
        }
      >
        <Routes>
          {/* Login is now the first page */}
          <Route path="/" element={<Navigate to="/login" replace />} />
          <Route path="/login" element={<LoginPage />} />

          <Route path="/signup" element={<SignupPage />} />

          {/* Role-based dashboards */}
          <Route
            path="/farmer-dashboard"
            element={
              <RoleRoute allowedRole="FARMER">
                <Dashboard role="FARMER" />
              </RoleRoute>
            }
          />

          <Route
            path="/buyer-dashboard"
            element={
              <RoleRoute allowedRole="BUYER">
                <Dashboard role="BUYER" />
              </RoleRoute>
            }
          />

          <Route
            path="/admin-dashboard"
            element={
              <RoleRoute allowedRole="ADMIN">
                <Dashboard role="ADMIN" />
              </RoleRoute>
            }
          />

          {/* Existing feature pages - their original components are reused */}
          <Route path="/farmer" element={<FarmerView />} />
          <Route path="/market" element={<MarketplaceView />} />
          <Route path="/demand-pools" element={<DemandPoolsView />} />
          <Route path="/reservations" element={<BuyerReservationsView />} />
          <Route path="/farmer-notification" element={<FarmerNotification />} />

          <Route path="/batches" element={<BatchQueue />} />
          <Route path="/batches/:id" element={<BatchDetail />} />

          <Route
            path="/pickup-map"
            element={
              <PlaceholderView
                title="OpenStreetMap Pickup Hub Selector"
                moduleCode="Mod 3.2"
              />
            }
          />

          <Route
            path="/auctions"
            element={
              <PlaceholderView
                title="Double-Auction Market-Clearing Engine"
                moduleCode="Mod 2.2"
              />
            }
          />

          <Route
            path="/financial"
            element={
              <PlaceholderView
                title="MFS Escrow & Financial Ledger"
                moduleCode="Mod 3.3"
              />
            }
          />

          <Route
            path="/basic-phone"
            element={<BasicPhonePage />}
          />

          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </main>
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppContent />
    </BrowserRouter>
  );
}
