import { useLanguage } from '../i18n';
import { NavLink } from 'react-router-dom';

export default function Navbar({ health }) {
  const { t } = useLanguage();
  return (
    <nav className="navbar">
      <div className="brand">
        Shashya<span>Setu BD</span>
      </div>

      <div className="nav-links">
        <NavLink to="/market" className="nav-link">{t('Marketplace')}</NavLink>
        <NavLink to="/farmer" className="nav-link">{t('Farmer Portal')}</NavLink>
        <NavLink to="/batches" className="nav-link">{t('Hub inspections')}</NavLink>
        <NavLink to="/auctions" className="nav-link">{t('Double Auction')}</NavLink>
        <NavLink to="/financial" className="nav-link">{t('Escrow & Ledger')}</NavLink>
        <NavLink to="/weather" className="nav-link">{t('Weather Advisory')}</NavLink>
        <NavLink to="/cart" className="nav-link">{t('Cart & Checkout')}</NavLink>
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