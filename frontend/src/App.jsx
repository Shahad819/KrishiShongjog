import CropDoctor from './views/CropDoctor';
import BasicPhonePage from './components/BasicPhonePage';
import Haat from './views/Haat';
import { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation, NavLink, useNavigate } from 'react-router-dom';

import Receipts from './views/Receipts';
import AuctionEngineView from './views/AuctionEngineView';
import Dashboard from './components/Dashboard';

import LoginPage from './components/LoginPage';
import FarmerView from './views/FarmerView';
import MarketplaceView from './views/MarketplaceView';
import DemandPoolsView from './views/DemandPoolsView';
import BuyerReservationsView from './views/BuyerReservationsView';
import FarmerNotification from './views/FarmerNotification';
import { BatchQueue, BatchDetail } from './views/BatchViews';
import SignupPage from './components/SignupPage';
import SharedDeliveries from './views/SharedDeliveries';
import BuyerDeliveryTracking from './views/BuyerDeliveryTracking';
import WhatShouldIGrowNext from './views/WhatShouldIGrowNext';
import FarmerRecommendations from './views/FarmerRecommendations';
import { LanguageToggle, useLanguage, translateDocument } from './i18n';
import CartCheckoutView from './views/CartCheckoutView';
import FinancialLedgerView from './views/FinancialLedgerView';
import WeatherAdvisoryView from './views/WeatherAdvisoryView';
import RatingsView from './views/RatingsView';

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

  if (!allowedRole.split('|').includes(user.role)) {
    const correctDashboard = {
      FARMER: '/farmer-dashboard',
      BUYER: '/buyer-dashboard',
      ADMIN: '/admin-dashboard',
      HUB_MANAGER: '/hub-dashboard',
    };

    return <Navigate to={correctDashboard[user.role] || '/login'} replace />;
  }

  return children;
}


const primaryNavigation = [
  { label: 'Home', to: '/farmer-dashboard', roles: ['FARMER'] },
  { label: 'Weather Advisory', to: '/weather', roles: ['FARMER', 'ADMIN', 'HUB_MANAGER'] },
  { label: 'Home', to: '/buyer-dashboard', roles: ['BUYER'] },
  { label: 'Home', to: '/hub-dashboard', roles: ['HUB_MANAGER'] },
  { label: 'Home', to: '/admin-dashboard', roles: ['ADMIN'] },
  { label: 'Harvest Marketplace', to: '/market', roles: ['FARMER','BUYER','ADMIN','HUB_MANAGER'] },
  { label: 'Crop Listing', to: '/farmer', roles: ['FARMER'] },
  { label: 'Cart & Checkout', to: '/cart', roles: ['BUYER'] },
  { label: 'From Which Farmer Should I Buy?', to: '/farmer-recommendations', roles: ['BUYER'] },
  { label: 'My Reservations', to: '/reservations', roles: ['BUYER','ADMIN'] },
  { label: 'Demand Pool', to: '/demand-pools', roles: ['FARMER','BUYER','ADMIN'] },
  { label: 'Price Lock & Auctions', to: '/auctions', roles: ['FARMER','BUYER','ADMIN','HUB_MANAGER'] },
  { label: 'My Deliveries', to: '/my-deliveries', roles: ['BUYER'] },
  { label: 'Shared Deliveries', to: '/shared-deliveries', roles: ['ADMIN','HUB_MANAGER'] },
  { label: 'Notifications', to: '/farmer-notification', roles: ['FARMER'] },
  { label: 'Batches & QR', to: '/batches', roles: ['HUB_MANAGER','ADMIN'] },
  { label: 'Price Receipts', to: '/receipts', roles: ['FARMER','BUYER','HUB_MANAGER','ADMIN'] },
  { label: 'Freshness Monitor', to: '/freshness', roles: ['HUB_MANAGER','ADMIN'] },
  { label: 'Crop Disease', to: '/crop-doctor', roles: ['FARMER','HUB_MANAGER'] },
  { label: 'What Should I Grow Next?', to: '/what-should-i-grow-next', roles: ['FARMER'] },
  { label: 'Weather Advisory', to: '/weather', roles: ['FARMER'] },
  { label: 'HaatSathi', to: '/haat', roles: ['FARMER'] },
  { label: 'Ratings & Reports', to: '/ratings', roles: ['FARMER','BUYER','ADMIN'] },
  { label: 'Financial Ledger', to: '/financial', roles: ['HUB_MANAGER','ADMIN'] },
];

function AppShell({ children, user }) {
  const navigate = useNavigate();
  const links = primaryNavigation.filter(item => item.roles.includes(user?.role));
  const logout = () => {
    localStorage.removeItem('shashyaSetuUser');
    navigate('/login', { replace: true });
  };
  return (
    <div className="shashya-shell">
      <aside className="shashya-sidebar">
        <NavLink to="/" className="shashya-brand">
          <span className="brand-mark">🌾</span>
          <span>ShashyaSetu <b>BD</b></span>
        </NavLink>
        <div className="sidebar-user">
          <span className="sidebar-avatar">{(user?.name || user?.role || 'S').slice(0,1).toUpperCase()}</span>
          <span><strong>{user?.name || 'ShashyaSetu user'}</strong><small>{(user?.role || '').replace('_',' ')}</small></span>
        </div>
        <nav className="shashya-nav" aria-label="Main navigation">
          {links.map((item, index) => (
            <NavLink key={`${item.to}-${index}`} to={item.to}
              className={({isActive}) => `shashya-nav-link${isActive ? ' active' : ''}`}>
              {item.label}
            </NavLink>
          ))}
        </nav>
        <button className="sidebar-logout" onClick={logout}>Sign out</button>
      </aside>
      <div className="shashya-main">
        <header className="shashya-topbar">
          <div><span className="topbar-kicker">BANGLADESH AGRICULTURAL MARKETPLACE</span><strong>Connecting farmers, buyers & hubs</strong></div>
          <div className="topbar-right"><span className="online-dot"/><span>{user?.role?.replace('_',' ')}</span></div>
        </header>
        <div className="shashya-content">{children}</div>
      </div>
    </div>
  );
}

function AppContent() {
  const { language } = useLanguage();
  const location = useLocation();

  useEffect(() => {
    const apply = () => translateDocument(language);
    apply();
    const observer = new MutationObserver(() => apply());
    observer.observe(document.body, { subtree: true, childList: true, characterData: true });
    return () => observer.disconnect();
  }, [language]);


  const activeUser = getCurrentUser();
  const useShell = Boolean(activeUser) && !['/login','/signup','/basic-phone'].includes(location.pathname)
    ;

  const routeContent = (
    <Routes>
          <Route path="/crop-doctor" element={<RoleRoute allowedRole="FARMER|HUB_MANAGER"><CropDoctor /></RoleRoute>} />
          <Route path="/basic-phone" element={<BasicPhonePage />} />
<Route path="/haat" element={<RoleRoute allowedRole="FARMER"><Haat/></RoleRoute>}/>
          {/* Login is now the first page */}
          <Route path="/" element={<Navigate to="/login" replace />} />
          <Route
            path="/hub-dashboard"
            element={
              <RoleRoute allowedRole="HUB_MANAGER">
                <Dashboard role="HUB_MANAGER" />
              </RoleRoute>
            }
          />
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
          <Route path="/weather" element={<RoleRoute allowedRole="FARMER|ADMIN|HUB_MANAGER"><WeatherAdvisoryView /></RoleRoute>} />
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
          <Route path="/farmer" element={<RoleRoute allowedRole="FARMER"><FarmerView /></RoleRoute>} />
          <Route path="/market" element={<MarketplaceView />} />
          <Route path="/demand-pools" element={<DemandPoolsView />} />
          <Route path="/reservations" element={<BuyerReservationsView />} />
          <Route path="/farmer-notification" element={<RoleRoute allowedRole="FARMER"><FarmerNotification /></RoleRoute>} />

          <Route path="/batches" element={<BatchQueue />} />
          <Route path="/batches/:id" element={<BatchDetail />} />

          <Route path="/weather" element={<RoleRoute allowedRole="FARMER"><WeatherAdvisoryView /></RoleRoute>} />
          <Route path="/cart" element={<RoleRoute allowedRole="BUYER"><CartCheckoutView /></RoleRoute>} />
          <Route path="/what-should-i-grow-next" element={<RoleRoute allowedRole="FARMER"><WhatShouldIGrowNext /></RoleRoute>} />
          <Route path="/farmer-recommendations" element={<RoleRoute allowedRole="BUYER"><FarmerRecommendations /></RoleRoute>} />
          <Route path="/ratings" element={<RoleRoute allowedRole="FARMER|BUYER|ADMIN"><RatingsView /></RoleRoute>} />
          <Route path="/farm-intelligence" element={<Navigate to="/what-should-i-grow-next" replace />} />

          <Route path="/shared-deliveries" element={<RoleRoute allowedRole="ADMIN|HUB_MANAGER"><SharedDeliveries /></RoleRoute>} />
          <Route path="/my-deliveries" element={<RoleRoute allowedRole="BUYER|ADMIN"><BuyerDeliveryTracking /></RoleRoute>} />
          


          <Route
            path="/auctions"
            element={
              <RoleRoute allowedRole="ADMIN|FARMER|BUYER|HUB_MANAGER">
                <AuctionEngineView />
              </RoleRoute>
            }
          />
          <Route path="/receipts/:id?" element={<Receipts key="receipts" />} />
          <Route
            path="/freshness"
            element={
              <RoleRoute allowedRole="ADMIN|HUB_MANAGER">
                <Receipts key="fresh" fresh />
              </RoleRoute>
            }
          />
          <Route
            path="/financial"
            element={<RoleRoute allowedRole="ADMIN|HUB_MANAGER"><FinancialLedgerView /></RoleRoute>}
          />


          <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  );

  return (
    <>
      <LanguageToggle />
      {useShell ? <AppShell user={activeUser}>{routeContent}</AppShell> :
        <main className={location.pathname.endsWith('-dashboard') || ['/login','/signup','/basic-phone'].includes(location.pathname) ? '' : 'page-container'}>
          {routeContent}
        </main>}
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