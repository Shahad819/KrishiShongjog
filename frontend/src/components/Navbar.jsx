import { NavLink } from 'react-router-dom';

export default function Navbar({ health }) {
  return (
    <nav className="navbar">
      <div className="brand">
        Krishi<span>Shongjog</span>
      </div>

      <div className="nav-links">
        <NavLink to="/market" className="nav-link">Marketplace</NavLink>
        <NavLink to="/demand-pools" className="nav-link">Demand Pools</NavLink>
        <NavLink to="/reservations" className="nav-link">My Reservations</NavLink>
        <NavLink to="/farmer-notification" className="nav-link">Farmer Notifications</NavLink>
        <NavLink to="/pickup-map" className="nav-link">Pickup Hubs</NavLink>
        <NavLink to="/auctions" className="nav-link">Double Auction</NavLink>
        <NavLink to="/financial" className="nav-link">Escrow &amp; Ledger</NavLink>
      </div>

      <div className="status-pill">
        {health.status === 'ok'
          ? `DB Connected (${health.listingsCount} listings)`
          : health.status === 'checking'
          ? 'Checking API...'
          : 'API Offline'}
      </div>
    </nav>
  );
}
