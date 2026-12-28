import { useEffect, useState } from 'react';
import axios from 'axios';

const API_BASE = '/api/v1';

const UNIT_FACTORS = {
  MON: 37.324,
  TON: 1000,
  GRAM: 0.001,
  KG: 1,
};

const UNIT_LABELS = {
  MON: 'Mon (মণ)',
  TON: 'Ton (টন)',
  GRAM: 'Gram (গ্রাম)',
  KG: 'Kilogram (kg)',
};

const EMPTY_LISTING = {
  cropId: '',
  hubId: '',
  quantity: '',
  unit: 'MON',
  grade: 'A',
  asking_price_bdt: '',
  harvest_date: '',
};

function getLoggedInFarmer() {
  try {
    return JSON.parse(localStorage.getItem('shashyaSetuUser') || 'null');
  } catch {
    return null;
  }
}

export default function FarmerView() {
  const farmer = getLoggedInFarmer();
  const farmerId = farmer?._id || farmer?.id || '';
  const [crops, setCrops] = useState([]);
  const [hubs, setHubs] = useState([]);
  const [metaLoading, setMetaLoading] = useState(true);
  const [listing, setListing] = useState(EMPTY_LISTING);
  const [listingMessage, setListingMessage] = useState('');
  const [listingError, setListingError] = useState('');
  const [listingLoading, setListingLoading] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadMarketMeta() {
      try {
        setMetaLoading(true);
        const response = await axios.get(`${API_BASE}/market/meta`);
        if (!active) return;
        setCrops(response.data.data.crops || []);
        setHubs((response.data.data.hubs || []).filter(hub => hub.is_active === true));
      } catch (err) {
        if (active) setListingError(
          err.response?.data?.message || 'Could not load crops and collection hubs.'
        );
      } finally {
        if (active) setMetaLoading(false);
      }
    }
    loadMarketMeta();
    return () => { active = false; };
  }, []);

  function handleListingChange(event) {
    setListing(previous => ({ ...previous, [event.target.name]: event.target.value }));
    setListingMessage('');
    setListingError('');
  }

  const quantityInKg = Number(
    (Number(listing.quantity) * UNIT_FACTORS[listing.unit]).toPrecision(15)
  );
  const validQuantity = listing.quantity !== '' &&
    Number.isFinite(quantityInKg) && quantityInKg > 0;

  async function handleCreateListing(event) {
    event.preventDefault();
    setListingMessage('');
    setListingError('');

    if (!farmerId) {
      setListingError('Your farmer account could not be identified. Please log in again.');
      return;
    }

    setListingLoading(true);
    try {
      if (!listing.cropId || !listing.hubId) {
        throw new Error('Please select a crop and collection hub.');
      }
      if (!validQuantity) throw new Error('Please enter a valid crop quantity.');
      if (!Number.isFinite(Number(listing.asking_price_bdt)) ||
          Number(listing.asking_price_bdt) <= 0) {
        throw new Error('Please enter a valid asking price.');
      }
      if (!listing.harvest_date) throw new Error('Please select a harvest date.');

      const response = await axios.post(`${API_BASE}/market/listings`, {
        farmerId,
        cropId: listing.cropId,
        hubId: listing.hubId,
        grade: listing.grade,
        quantity_kg: quantityInKg,
        asking_price_bdt: Number(listing.asking_price_bdt),
        harvest_date: listing.harvest_date,
      });

      setListingMessage(
        `Crop listing created successfully! Listing ID: ${response.data.data.listing_id || 'Created'}`
      );
      setListing(EMPTY_LISTING);
    } catch (err) {
      setListingError(
        err.response?.data?.message || err.message || 'Could not create crop listing.'
      );
    } finally {
      setListingLoading(false);
    }
  }

  return (
    <div>
      <div className="section-header">
        <div>
          <h1 className="page-title">Crop Listing</h1>
          <p className="page-subtitle">
            Publish your available harvest to the marketplace.
          </p>
        </div>
      </div>

      <div className="card">
        <h2>List Your Crop</h2>
        <p className="page-subtitle">
          Your signed-in farmer account will be attached to this listing.
        </p>

        {farmer && (
          <div className="guidance-box" style={{ marginBottom: '1rem' }}>
            <strong>{farmer.name || 'Logged-in Farmer'}</strong>
            {farmer.user_id ? <p>Farmer ID: {farmer.user_id}</p> : null}
            {farmer.phone ? <p>Mobile: {farmer.phone}</p> : null}
          </div>
        )}

        {listingMessage && <div className="guidance-box">{listingMessage}</div>}
        {listingError && <div className="alert-error">{listingError}</div>}

        <form onSubmit={handleCreateListing}>
          <div className="form-grid" style={{ marginTop: '1rem' }}>
            <div className="form-field">
              <label>Crop</label>
              <select name="cropId" value={listing.cropId} onChange={handleListingChange} required disabled={metaLoading}>
                <option value="">Select crop</option>
                {crops.map(crop => <option key={crop._id} value={crop._id}>{crop.name}</option>)}
              </select>
            </div>

            <div className="form-field">
              <label>Collection Hub</label>
              <select name="hubId" value={listing.hubId} onChange={handleListingChange} required disabled={metaLoading}>
                <option value="">Select collection hub</option>
                {hubs.map(hub => <option key={hub._id} value={hub._id}>{hub.name}</option>)}
              </select>
            </div>

            <div className="form-field">
              <label>Quantity</label>
              <input type="number" min="0.001" step="any" name="quantity" value={listing.quantity} onChange={handleListingChange} placeholder="Enter quantity" required />
            </div>

            <div className="form-field">
              <label>Unit</label>
              <select name="unit" value={listing.unit} onChange={handleListingChange}>
                {Object.entries(UNIT_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>

            <div className="form-field">
              <label>Grade</label>
              <select name="grade" value={listing.grade} onChange={handleListingChange}>
                <option value="A">Grade A</option>
                <option value="B">Grade B</option>
                <option value="C">Grade C</option>
              </select>
            </div>

            <div className="form-field">
              <label>Asking Price (BDT per kg)</label>
              <input type="number" min="0.01" step="any" name="asking_price_bdt" value={listing.asking_price_bdt} onChange={handleListingChange} placeholder="Enter price per kg" required />
            </div>

            <div className="form-field">
              <label>Harvest Date</label>
              <input type="date" name="harvest_date" value={listing.harvest_date} onChange={handleListingChange} required />
            </div>
          </div>

          {validQuantity && (
            <p className="page-subtitle" style={{ marginTop: '1rem' }}>
              Converted quantity: {quantityInKg.toLocaleString()} kg
            </p>
          )}

          <button className="btn btn-primary" type="submit" disabled={listingLoading || metaLoading || !farmerId} style={{ marginTop: '1.2rem' }}>
            {listingLoading ? 'Creating Listing...' : 'Create Crop Listing'}
          </button>
        </form>
      </div>
    </div>
  );
}
