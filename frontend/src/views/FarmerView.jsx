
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

const toEnglishDigits = (value) =>
  String(value ?? '').replace(/[০-৯]/g, (digit) =>
    String('০১২৩৪৫৬৭৮৯'.indexOf(digit))
  );

const cleanPhoneNumber = (value) =>
  toEnglishDigits(value).replace(/[\s-]/g, '');

export default function FarmerView() {
  const [crops, setCrops] = useState([]);
  const [hubs, setHubs] = useState([]);
  const [metaLoading, setMetaLoading] = useState(true);
  const [metaError, setMetaError] = useState('');

  const [verificationPhone, setVerificationPhone] = useState('');
  const [verifiedFarmer, setVerifiedFarmer] = useState(null);
  const [verificationMessage, setVerificationMessage] = useState('');
  const [verificationError, setVerificationError] = useState('');
  const [verificationLoading, setVerificationLoading] = useState(false);

  const [listing, setListing] = useState(EMPTY_LISTING);
  const [listingMessage, setListingMessage] = useState('');
  const [listingError, setListingError] = useState('');
  const [listingLoading, setListingLoading] = useState(false);

  // Load available crops and active collection hubs.
  async function loadMarketMeta() {
    try {
      setMetaLoading(true);
      setMetaError('');

      const response = await axios.get(`${API_BASE}/market/meta`);

      setCrops(response.data.data.crops || []);

      setHubs(
        (response.data.data.hubs || []).filter(
          (hub) => hub.is_active === true
        )
      );
    } catch (err) {
      setMetaError(
        err.response?.data?.message ||
          'Could not load crops and collection hubs.'
      );
    } finally {
      setMetaLoading(false);
    }
  }

  useEffect(() => {
    loadMarketMeta();
  }, []);

  // Verify the farmer using their registered mobile number.
  async function handleVerifyFarmer(event) {
    event.preventDefault();

    setVerificationMessage('');
    setVerificationError('');
    setListingMessage('');
    setListingError('');
    setVerifiedFarmer(null);
    setVerificationLoading(true);

    try {
      const phone = cleanPhoneNumber(verificationPhone);

      if (!/^01[0-9]{9}$/.test(phone)) {
        throw new Error('Enter a valid 11-digit mobile number.');
      }

      const response = await axios.get(
        `${API_BASE}/farmers/check/${encodeURIComponent(phone)}`
      );

      const farmer = response.data.data;

      if (!farmer?._id) {
        throw new Error(
          'Farmer verification response does not contain a MongoDB ID.'
        );
      }

      setVerifiedFarmer(farmer);
      setVerificationPhone(phone);

      setVerificationMessage(
        `Verification successful! Welcome, ${farmer.name}.`
      );

      setListing({ ...EMPTY_LISTING });
    } catch (err) {
      setVerifiedFarmer(null);

      setVerificationError(
        err.response?.data?.message ||
          err.message ||
          'Farmer verification failed.'
      );
    } finally {
      setVerificationLoading(false);
    }
  }

  // Clear verification whenever the phone number changes.
  function handleVerificationPhoneChange(event) {
    setVerificationPhone(event.target.value);
    setVerifiedFarmer(null);
    setVerificationMessage('');
    setVerificationError('');
    setListingMessage('');
    setListingError('');
  }

  // Handle crop listing form changes.
  function handleListingChange(event) {
    setListing((previous) => ({
      ...previous,
      [event.target.name]: event.target.value,
    }));

    setListingMessage('');
    setListingError('');
  }

  // Convert the entered quantity into kilograms.
  const quantityInKg = Number(
    (
      Number(listing.quantity) * UNIT_FACTORS[listing.unit]
    ).toPrecision(15)
  );

  const validQuantity =
    listing.quantity !== '' &&
    Number.isFinite(quantityInKg) &&
    quantityInKg > 0;

  const conversionFactor = UNIT_FACTORS[listing.unit];

  // Submit the crop listing.
  async function handleCreateListing(event) {
    event.preventDefault();

    setListingMessage('');
    setListingError('');

    if (!verifiedFarmer?._id) {
      setListingError(
        'Please verify your registered mobile number before listing a crop.'
      );
      return;
    }

    setListingLoading(true);

    try {
      if (!listing.cropId || !listing.hubId) {
        throw new Error('Please select a crop and collection hub.');
      }

      if (!validQuantity) {
        throw new Error('Please enter a valid crop quantity.');
      }

      if (
        !Number.isFinite(Number(listing.asking_price_bdt)) ||
        Number(listing.asking_price_bdt) <= 0
      ) {
        throw new Error('Please enter a valid asking price.');
      }

      if (!listing.harvest_date) {
        throw new Error('Please select a harvest date.');
      }

      const response = await axios.post(
        `${API_BASE}/market/listings`,
        {
          farmerId: verifiedFarmer._id,
          cropId: listing.cropId,
          hubId: listing.hubId,
          grade: listing.grade,
          quantity_kg: quantityInKg,
          asking_price_bdt: Number(listing.asking_price_bdt),
          harvest_date: listing.harvest_date,
        }
      );

      setListingMessage(
        `Crop listing created successfully! Listing ID: ${
          response.data.data.listing_id || 'Created'
        }`
      );

      setListing({ ...EMPTY_LISTING });
    } catch (err) {
      setListingError(
        err.response?.data?.message ||
          err.message ||
          'Could not create crop listing.'
      );
    } finally {
      setListingLoading(false);
    }
  }

  return (
    <div>
      {/* PAGE HEADER */}
      <div className="section-header">
        <div>
          <h1 className="page-title">Farmer Portal</h1>
          <p className="page-subtitle">
            Farmer Verification and Crop Listing
          </p>
        </div>
      </div>

      {/* FARMER VERIFICATION */}
      <div className="card">
        <h2>Farmer Verification</h2>

        <p className="page-subtitle">
          Verify your registered mobile number before listing crops.
        </p>

        {verificationMessage && (
          <div className="guidance-box">
            {verificationMessage}
          </div>
        )}

        {verificationError && (
          <div className="alert-error">
            {verificationError}
          </div>
        )}

        <form onSubmit={handleVerifyFarmer}>
          <div className="form-field" style={{ marginTop: '1rem' }}>
            <label>Registered Mobile Number</label>

            <input
              type="tel"
              value={verificationPhone}
              onChange={handleVerificationPhoneChange}
              placeholder="01XXXXXXXXX"
              required
            />
          </div>

          <button
            className="btn btn-primary"
            type="submit"
            disabled={verificationLoading}
            style={{ marginTop: '1rem' }}
          >
            {verificationLoading ? 'Verifying...' : 'Verify Farmer'}
          </button>
        </form>

        {verifiedFarmer && (
          <div
            className="guidance-box"
            style={{ marginTop: '1rem' }}
          >
            <strong>Verified Farmer</strong>
            <p>Name: {verifiedFarmer.name}</p>
            <p>Farmer ID: {verifiedFarmer.user_id}</p>
            <p>Phone: {verifiedFarmer.phone}</p>
          </div>
        )}
      </div>

      {/* CROP LISTING */}
      <div className="card" style={{ marginTop: '1.5rem' }}>
        <h2>List Your Crop</h2>

        <p className="page-subtitle">
          Register your available harvest for the marketplace.
        </p>

        {metaError && (
          <div className="alert-error">
            {metaError}
          </div>
        )}

        {!verifiedFarmer ? (
          <div className="guidance-box">
            Please verify your registered mobile number above to unlock
            crop listing.
          </div>
        ) : metaLoading ? (
          <p>Loading crops and collection hubs...</p>
        ) : crops.length === 0 || hubs.length === 0 ? (
          <p>No crops or active collection hubs are available.</p>
        ) : (
          <>
            {listingMessage && (
              <div className="guidance-box">
                {listingMessage}
              </div>
            )}

            {listingError && (
              <div className="alert-error">
                {listingError}
              </div>
            )}

            <form onSubmit={handleCreateListing}>
              <div
                className="form-grid"
                style={{ marginTop: '1rem' }}
              >
                <div className="form-field">
                  <label>Verified Farmer</label>

                  <input
                    value={`${
                      verifiedFarmer.name
                    } (${
                      verifiedFarmer.user_id ||
                      verifiedFarmer.phone
                    })`}
                    readOnly
                  />
                </div>

                <div className="form-field">
                  <label>Select Crop</label>

                  <select
                    name="cropId"
                    value={listing.cropId}
                    onChange={handleListingChange}
                    required
                  >
                    <option value="">Choose crop</option>

                    {crops.map((crop) => (
                      <option key={crop._id} value={crop._id}>
                        {crop.name} — {crop.bangla_name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label>Collection Hub</label>

                  <select
                    name="hubId"
                    value={listing.hubId}
                    onChange={handleListingChange}
                    required
                  >
                    <option value="">Choose hub</option>

                    {hubs.map((hub) => (
                      <option key={hub._id} value={hub._id}>
                        {hub.name} ({hub.district})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label>Crop Grade</label>

                  <select
                    name="grade"
                    value={listing.grade}
                    onChange={handleListingChange}
                    required
                  >
                    <option value="A">Grade A</option>
                    <option value="B">Grade B</option>
                    <option value="C">Grade C</option>
                  </select>
                </div>

                <div className="form-field">
                  <label>Crop Quantity</label>

                  <input
                    type="number"
                    name="quantity"
                    value={listing.quantity}
                    onChange={handleListingChange}
                    placeholder="Enter quantity"
                    min="0.001"
                    step="any"
                    required
                  />
                </div>

                <div className="form-field">
                  <label>Quantity Unit</label>

                  <select
                    name="unit"
                    value={listing.unit}
                    onChange={handleListingChange}
                  >
                    <option value="MON">Mon (মণ)</option>
                    <option value="TON">Ton (টন)</option>
                    <option value="GRAM">Gram (গ্রাম)</option>
                    <option value="KG">Kilogram (kg)</option>
                  </select>
                </div>

                <div className="form-field">
                  <label>Asking Price (BDT per kg)</label>

                  <input
                    type="number"
                    name="asking_price_bdt"
                    value={listing.asking_price_bdt}
                    onChange={handleListingChange}
                    placeholder="Price per kg"
                    min="0.01"
                    step="any"
                    required
                  />
                </div>

                <div className="form-field">
                  <label>Harvest Date</label>

                  <input
                    type="date"
                    name="harvest_date"
                    value={listing.harvest_date}
                    onChange={handleListingChange}
                    required
                  />
                </div>
              </div>

              {/* QUANTITY CONVERSION */}
              <div
                className="guidance-box"
                style={{ marginTop: '1rem' }}
              >
                <strong>Quantity Conversion to KG</strong>

                <p>
                  1 {UNIT_LABELS[listing.unit]} = {conversionFactor} KG
                </p>

                <p>
                  Entered quantity:{' '}
                  {listing.quantity || '0'} {listing.unit}
                </p>

                <p>
                  Converted quantity:{' '}
                  <strong>
                    {validQuantity
                      ? `${quantityInKg} KG`
                      : '0.00 KG'}
                  </strong>
                </p>

                <p>
                  The marketplace will receive the converted quantity
                  in KG.
                </p>
              </div>

              <button
                className="btn btn-primary"
                type="submit"
                disabled={listingLoading}
                style={{ marginTop: '1.2rem' }}
              >
                {listingLoading
                  ? 'Creating Listing...'
                  : 'Submit Crop Listing'}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
