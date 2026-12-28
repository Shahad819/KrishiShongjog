# m3.2 update notes

- Added a buyer-facing OpenStreetMap pickup-point selector using Leaflet. Active MongoDB hubs are displayed with address, district, coordinates and registered available capacity. Selecting a point saves it for the demand-pool reservation form.
- Replaced the former forecast-based AI intelligence and former weather-advisor screen with an agricultural knowledge hub and a static Bangladesh crop calendar. The prior external weather-provider integration is removed. No live weather forecasts or emergency weather predictions are claimed.
- Buyer reservation eligibility does not depend on hub inspection. The buyer still selects an active collection point; the existing inspection workflow remains separate.
- Added a broad English/Bengali translation dictionary and retained the language toggle. Some specialist operational text may still need human translation review.
- Existing marketplace, demand-pool, price-lock, reservation, auction, delivery, receipt and MongoDB models/data are retained.

## Verification notes

- Node.js syntax checks passed for the changed backend JavaScript files.
- TypeScript's JSX parser completed across all frontend `.jsx` files without syntax diagnostics.
- A full Vite production build and live API integration test were not run in this workspace because project dependencies and a MongoDB/live external portal and MongoDB runtime were not installed/configured here.
- The inherited frontend lockfile does not yet include the Leaflet packages already declared in `frontend/package.json`. Run `npm install` inside `frontend` (not `npm ci`) once after extraction to synchronize the lockfile and install the map dependencies.

- Added admin/hub-manager Start Delivery control with an entered actual start time; ETA is calculated from OSRM route duration. Buyers can view their own assigned delivery and estimated arrival on My Delivery Tracking. This is not live GPS tracking.


## Delivery scheduling and distance-based ETA update
- Admin can schedule a shared delivery for a future date/time or start it at the present time.
- Future departures are saved as SCHEDULED and become IN_TRANSIT when their scheduled time is reached and a tracking/planning request refreshes the record.
- Buyer ETA is calculated from OSRM road distance divided by DELIVERY_AVERAGE_SPEED_KMH (default 30 km/h), then added to the scheduled/actual departure time.
- This is an estimated road-distance calculation, not live GPS or traffic-aware tracking.
- Added scheduled departure and estimated travel time to buyer tracking.


