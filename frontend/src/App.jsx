import { useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import axios from 'axios';
import Navbar from './components/Navbar';
import FarmerView from './views/FarmerView';
import BasicPhone from './components/BasicPhone';
import MarketplaceView from './views/MarketplaceView';

const API_BASE = 'http://localhost:5000/api/v1';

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

export default function App() {
  const [health, setHealth] = useState({ status: 'checking' });

  useEffect(() => {
    axios
      .get(`${API_BASE}/health`)
      .then((res) => setHealth(res.data))
      .catch(() => setHealth({ status: 'offline' }));
  }, []);

  return (
    <BrowserRouter>
      <Navbar health={health} />

      <main className="page-container">
        <Routes>
          <Route path="/" element={<Navigate to="/market" replace />} />
          <Route path="/farmer" element={<FarmerView />} />
          <Route path="/basic-phone" element={<BasicPhone />} />
          <Route path="/market" element={<MarketplaceView />} />
          <Route path="/pickup-map" element={<PlaceholderView title="OpenStreetMap Pickup Hub Selector" moduleCode="Mod 3.2" />} />
          <Route path="/auctions" element={<PlaceholderView title="Double-Auction Market-Clearing Engine" moduleCode="Mod 2.2" />} />
          <Route path="/financial" element={<PlaceholderView title="MFS Escrow & Financial Ledger" moduleCode="Mod 3.3" />} />
        </Routes>
      </main>
    </BrowserRouter>
  );
}
