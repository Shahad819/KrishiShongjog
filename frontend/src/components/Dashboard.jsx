import { useEffect, useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { Sprout, ShoppingBasket, Package, ClipboardList, TrendingUp, CloudSun, Store, Star, Truck, ShieldCheck, Wallet, Users, Bell, QrCode, ScanSearch, ArrowRight } from 'lucide-react';
import './Dashboard.css';

const dashboardMenus = {
  FARMER: [
    {title:'Crop Listing',description:'Publish and manage expected harvests and available stock.',path:'/farmer',icon:Sprout},
    {title:'Harvest Marketplace',description:'Browse crop listings, availability and verified benchmarks.',path:'/market',icon:Store},
    {title:'Demand Pool',description:'See live demand, farmer confirmations and price-lock status.',path:'/demand-pools',icon:Users},
    {title:'Price Lock & Auctions',description:'Review matching offers, clearing prices and confirmations.',path:'/auctions',icon:TrendingUp},
    {title:'What Should I Grow Next?',description:'Rank crops using planting seasons, buyer demand and purchase history.',path:'/what-should-i-grow-next',icon:TrendingUp},
    {title:'Weather Advisory',description:'Check forecast-based harvest risk and advisory actions.',path:'/weather',icon:CloudSun},
    {title:'HaatSathi',description:'Compare local haat earnings, travel costs and sale-price reports.',path:'/haat',icon:Store},
    {title:'Crop Disease Finder',description:'Check crop symptoms with the available disease model.',path:'/crop-doctor',icon:ScanSearch},
    {title:'Ratings & Reports',description:'View your farmer rating and buyer reliability ratings.',path:'/ratings',icon:Star},
    {title:'Price Receipts & Payouts',description:'Review payout deductions and confirm or dispute receipts.',path:'/receipts',icon:Wallet},
    {title:'Notifications',description:'View reservation, demand-pool and price-lock updates.',path:'/farmer-notification',icon:Bell},
  ],
  BUYER: [
    {title:'Harvest Marketplace',description:'Browse crops, compare prices and add retail quantities to your cart.',path:'/market',icon:Store},
    {title:'Cart & Checkout',description:'Review your cart and complete mock bKash/Nagad checkout.',path:'/cart',icon:ShoppingBasket},
    {title:'From Which Farmer Should I Buy?',description:'Compare the same crop by asking price, rating, quality and stock.',path:'/farmer-recommendations',icon:Star},
    {title:'My Orders & Receipts',description:'Review purchases, confirm delivery with OTP or raise a dispute.',path:'/receipts',icon:Package},
    {title:'My Reservations',description:'View expected harvest reservations and status.',path:'/reservations',icon:ClipboardList},
    {title:'Demand Pool',description:'Create and monitor pooled crop demand.',path:'/demand-pools',icon:Users},
    {title:'Price Lock & Auctions',description:'Submit bids and review matching results.',path:'/auctions',icon:TrendingUp},
    {title:'My Delivery Tracking',description:'View route, estimated arrival and your delivery charge.',path:'/my-deliveries',icon:Truck},
    {title:'Ratings & Reports',description:'View your buyer rating and farmer reliability scores.',path:'/ratings',icon:Star},
  ],
  ADMIN: [
    {title:'Harvest Marketplace',description:'Inspect all crop listings, prices and availability.',path:'/market',icon:Store},
    {title:'Demand Pools & Reservations',description:'Monitor buyer pools, farmer confirmations and reservations.',path:'/demand-pools',icon:ClipboardList},
    {title:'Price Lock & Auctions',description:'Review bids, matching, clearing prices and lock conditions.',path:'/auctions',icon:TrendingUp},
    {title:'Hub Inspections & QR',description:'Grade batches, approve/reject and verify batch histories.',path:'/batches',icon:QrCode},
    {title:'Shared Truck Deliveries',description:'Consolidate orders, calculate OSRM routes and delivery charges.',path:'/shared-deliveries',icon:Truck},
    {title:'Freshness Monitor',description:'Review aging stock, alerts and markdown recommendations.',path:'/freshness',icon:ScanSearch},
    {title:'Ratings & Reports',description:'View both sides’ ratings and submit verified reports.',path:'/ratings',icon:Star},
    {title:'Escrow & Financial Ledger',description:'Review payments, refunds, escrow and farmer settlements.',path:'/financial',icon:Wallet},
    {title:'All Receipts & Disputes',description:'Review buyer OTP confirmations, payout receipts and disputes.',path:'/receipts',icon:ShieldCheck},
  ],
  HUB_MANAGER: [
    {title:'Hub Inspections & QR',description:'Grade batches, approve/reject and verify batch histories.',path:'/batches',icon:QrCode},
    {title:'Freshness Monitor',description:'Review aging stock, alerts and markdown recommendations.',path:'/freshness',icon:ScanSearch},
    {title:'Shared Truck Deliveries',description:'Plan compatible orders and delivery routes.',path:'/shared-deliveries',icon:Truck},
    {title:'Harvest Marketplace',description:'View current listings and availability.',path:'/market',icon:Store},
    {title:'Price Lock & Auctions',description:'Review matched auction activity.',path:'/auctions',icon:TrendingUp},
    {title:'Financial Ledger',description:'Review payment and settlement status.',path:'/financial',icon:Wallet},
  ],
};

const roleTitles = { HUB_MANAGER:'Hub Manager Dashboard', FARMER:'Farmer Dashboard', BUYER:'Buyer Dashboard', ADMIN:'Admin Dashboard' };
export default function Dashboard({ role }) {
  const navigate = useNavigate();
  const [alerts, setAlerts] = useState(null);
  const storedUser = JSON.parse(localStorage.getItem('shashyaSetuUser') || 'null');
  useEffect(() => {
    if (!['ADMIN', 'HUB_MANAGER'].includes(role)) return;
    const refresh = () => axios.get('/api/v1/receipts/freshness').then(({data}) => setAlerts(data.filter(r => ['Urgent','Watch','Reinspect'].includes(r.status)).length)).catch(() => setAlerts(null));
    refresh(); const timer = setInterval(refresh, 30000); return () => clearInterval(timer);
  }, [role]);
  const menus = dashboardMenus[role] || [];
  return <div className="dashboard-page">
    <section className="dashboard-home-banner">
      <div><span className="dashboard-eyebrow">SHASHYASETU BD · {role.replace('_',' ')}</span><h1>{roleTitles[role]}</h1><p>Connecting farmers, buyers and agricultural hubs across Bangladesh.</p></div>
      <div className="dashboard-banner-mark">🌾</div>
    </section>
    <section className="dashboard-welcome"><div><h2>Welcome, {storedUser?.name || role}</h2><p>Choose a service to continue.</p></div><span className="dashboard-status"><i/> System workspace</span></section>
    <section className="dashboard-grid">
      {menus.map(menu => { const Icon = menu.icon; return <button type="button" className="dashboard-menu-card" key={menu.path} onClick={() => navigate(menu.path)}>
        <span className="dashboard-card-icon"><Icon size={22}/></span><h3>{menu.title}</h3><p>{menu.description}</p>
        {menu.path === '/freshness' && alerts > 0 && <b className="dashboard-alert">{alerts} lots need attention</b>}
        <span className="dashboard-card-link">Open section <ArrowRight size={15}/></span>
      </button>;})}
    </section>
  </div>;
}
