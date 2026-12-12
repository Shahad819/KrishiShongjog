
import { useNavigate } from 'react-router-dom';
import './Dashboard.css';

const dashboardMenus = {
  FARMER: [
    { title: 'Farmer Verification & Crop Listing', description: 'Verify your farmer account and manage crop listings.', path: '/farmer' },
    { title: 'Marketplace', description: 'Explore available crops and market listings.', path: '/market' },
    { title: 'Demand Pools', description: 'View and access demand pool features.', path: '/demand-pools' },
    { title: 'Double Auction', description: 'Access the double-auction module.', path: '/auctions' },
    { title: 'Farmer Notifications', description: 'View farmer notifications.', path: '/farmer-notification' },
  ],
  BUYER: [
    { title: 'Marketplace', description: 'Browse available crop listings.', path: '/market' },
    { title: 'Demand Pools', description: 'Explore buyer demand pools.', path: '/demand-pools' },
    { title: 'My Reservations', description: 'View your crop reservations.', path: '/reservations' },
    { title: 'Double Auction', description: 'Access the double-auction module.', path: '/auctions' },
  ],
  ADMIN: [
    { title: 'Marketplace', description: 'View crop listings.', path: '/market' },
    { title: 'Demand Pool Status', description: 'Review demand pools.', path: '/demand-pools' },
    { title: 'Buyer Reservations', description: 'Review buyer reservations.', path: '/reservations' },
    { title: 'Hub Inspections', description: 'Access hub batch inspections.', path: '/batches' },
    { title: 'Pickup Hubs', description: 'Access the pickup hub selector.', path: '/pickup-map' },
    { title: 'Double Auction', description: 'Access the double-auction module.', path: '/auctions' },
    { title: 'Escrow & Ledger', description: 'Access the financial module.', path: '/financial' },
  ],
};

const roleTitles = {
  FARMER: 'Farmer Dashboard',
  BUYER: 'Buyer Dashboard',
  ADMIN: 'Admin Dashboard',
};

export default function Dashboard({ role }) {
  const navigate = useNavigate();

  const storedUser = JSON.parse(
    localStorage.getItem('shashyaSetuUser') || 'null'
  );

  const menus = dashboardMenus[role] || [];

  const handleLogout = () => {
    localStorage.removeItem('shashyaSetuUser');
    navigate('/login', { replace: true });
  };

  return (
    <div className="dashboard-page">
      <header className="dashboard-header">
        <div>
          <h1>Shashya<span>Setu BD</span></h1>
          <p>{roleTitles[role]}</p>
        </div>

        <div className="dashboard-user">
          <span>
            Welcome, <strong>{storedUser?.name || role}</strong>
          </span>
          <button onClick={handleLogout}>Logout</button>
        </div>
      </header>

      <section className="dashboard-welcome">
        <h2>Welcome to your dashboard</h2>
        <p>Select a section below to continue.</p>
      </section>

      <section className="dashboard-grid">
        {menus.map((menu) => (
          <button
            type="button"
            className="dashboard-menu-card"
            key={menu.path}
            onClick={() => navigate(menu.path)}
          >
            <h3>{menu.title}</h3>
            <p>{menu.description}</p>
            <span>Open section →</span>
          </button>
        ))}
      </section>
    </div>
  );
}
