# ShashyaSetu BD / KrishiShongjog

MERN-based agricultural marketplace and farmer-support coursework project.

## Start here

Read [START-HERE.md](START-HERE.md) for the Windows setup, demo users, Module 3 walkthrough, disease scanner and API key instructions. With MongoDB running, use `npm.cmd run first-run` in a new extraction. After installation use `npm.cmd start`. The older demo PDF predates this release.



## Buyer pickup-point map

Buyers can choose a collection point from the reservation workflow. The map uses OpenStreetMap tiles and Leaflet, displays active collection hubs from MongoDB, shows each hub's registered available capacity, and stores the selected hub so it can be preselected in the demand-pool reservation form. OpenStreetMap attribution is displayed in the map. Capacity is hub capacity, not a real-time crop inventory guarantee.

## Bangladesh crop calendar

The Bangladesh Crop Calendar dashboard entry has been replaced by a static Bangladesh seasonal crop calendar. It contains broad planting and harvesting windows from the project's crop reference data. No weather-provider integration is used.

## Buyer reservations

Buyer reservations validate the buyer, listing stock, optional demand pool and buyer-selected active collection point. Reservation creation does not require a hub inspection. Hub inspection/batch management remains a separate administrative workflow and is not a reservation prerequisite.

## Environment variables

The agricultural knowledge hub does not require an AI provider key. Keep all private credentials in the backend `.env` file and never expose them in frontend code.

## Shared delivery start and buyer ETA

Administrators and hub managers can enter the actual truck start time using **Start delivery**. The backend calculates an estimated arrival from the OSRM route duration and entered start time. Buyers can open **My Delivery Tracking** to see their own assigned delivery, status, start time and estimated arrival. This is a route-duration estimate, not live GPS tracking or traffic-aware prediction.

## Integrated teammate modules (commerce, finance and weather)

- The retail Cart & Checkout, Escrow & Ledger, and Open-Meteo Weather Advisory screens are integrated with the existing login-based application.
- Commerce endpoints require a logged-in buyer; the buyer identity is taken from the authenticated session rather than a buyer selector.
- The retail checkout uses the included **mock** bKash/Nagad provider. It is a demonstration simulator, not a live payment gateway.
- Shared Delivery transport charges are paid separately after the admin creates a delivery plan. The buyer pays the sum of their own quantity-weighted allocations for that truck; payment status and mock provider reference are stored on the delivery allocation. Farmer delivery tracking shows the transport amount allocated to the farmer's matched/confirmed quantity.
- English/Bangla language toggle remains global. New screens use the same translation layer; any newly introduced text not yet present in the dictionary may remain in English.
- Weather advisories are restricted to ADMIN/HUB_MANAGER accounts. The weather module's demand-pool popup records an advisory confirmation; it does not create a live BuyerDemandPool record or bypass the existing buyer-reservation/price-lock/farmer-confirmation workflow. If the optional ML service/model is unavailable, the weather module reports and uses its deterministic fallback.
