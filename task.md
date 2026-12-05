# KrishiShongjog — Member 2 Full-Stack Plan

Stack: MERN (MongoDB + Mongoose, Express, React, Node).
Learning rule: the assistant explains and provides the code; you type it, then we verify before the next task.

State key: `[ ]` pending · `[/]` in progress (only one) · `[x]` done

---

## 0. Review of the existing marketplace module

What is already solid:

- [x] Mongoose models: `User`, `Counter`, `Hub`, `Crop`, `MarketBenchmark`, `CropListing`
- [x] Seed script with farmers, buyers, hubs, crops, DAM benchmarks, and 5 listings
- [x] Market controller: list/filter/sort, DAM fairness tags, create listing, record benchmark, meta
- [x] React marketplace view, navbar, and design tokens (cream / leaf / gold / charcoal)
- [x] Health check, CORS, Socket.IO hook, central error handler

Must fix before anything else (server cannot boot today):

- [/] Move route file into `routes/` and remove the duplicate `dotenv` call in `server.js`

Notes kept for later, not blockers:

- `upsertBenchmark` always inserts a new row (history). The name says "upsert"; the latest row wins in `getBenchmarkMap`. Keep the history behavior and rename the handler when we touch it.
- `createListing` does not check that the farmer, crop, and hub ids exist, or that the user role is `FARMER`.
- Cards use 10px radius and a 1200px page width. The defense spec wants 16px radius and a 1440px desktop layout. Apply that on Member 2 screens.
- Frontend does not listen for the `market:listing_created` socket event yet.

---

## 1. Boot fix and smoke check

- [/] Create `routes/marketRoutes.js` (move it out of `controllers/`) and point `server.js` at `./routes/marketRoutes`
- [ ] Remove the second `require('dotenv').config()` in `server.js`
- [ ] Run `npm run seed`, start the API, and confirm `GET /api/v1/health` plus `GET /api/v1/market/listings`

---

## 2. Shared audit log (required before auction and escrow)

Every clearing run and every escrow state change must write an immutable log row.

- [ ] Model `models/AuditLog.js` — actor, action, entity, payload snapshot, createdAt. No update/delete paths.
- [ ] Service `services/auditService.js` — `writeAudit(entry)` only.
- [ ] Wire the marketplace create-listing and create-benchmark handlers to write one audit row each.

---

## 3. Member 1 mock (consumer shop — schemas, seed, placeholder routes only)

- [ ] Models: `Cart`, `Order` (status enum only, no checkout math)
- [ ] Seed two sample orders tied to existing buyers and listings
- [ ] Placeholder routes: `GET /api/v1/shop/catalog`, `GET /api/v1/shop/orders`
- [ ] Placeholder React route stays a card until Member 1 builds it. Do not implement cart or checkout logic.

---

## 4. Member 3 mock (farmer supply — schemas, seed, placeholder routes only)

- [ ] Models: `HarvestOffer` (minimum payout floor, grade, quantity, transit window), `InspectionQueue` item
- [ ] Seed offers from the existing Bogura / Rajshahi / Rangpur farmers
- [ ] Placeholder routes: `GET /api/v1/farmer/offers`, `GET /api/v1/farmer/inspections`
- [ ] Placeholder React card only. Do not implement offer submission logic.

---

## 5. Double-auction clearing engine (full implementation)

Business math lives in `services/`, not in the controller or the React view.

- [ ] Models: `DemandBid` (buyer, crop, grade, max price ceiling, quantity, hub, transit window), `ClearingRun`, `ClearingMatch`
- [ ] Service `services/clearingEngine.js`:
  - group by crop + grade
  - accept supply only if farmer floor is at or below the uniform price
  - accept demand only if buyer ceiling is at or above the uniform price
  - match quantity without exceeding available kg or hub capacity
  - reject pairs outside the transit window
  - compute one uniform clearing price per crop + grade
- [ ] Controller `controllers/clearingController.js` + `routes/clearingRoutes.js`
  - `POST /api/v1/clearing/run`
  - `GET /api/v1/clearing/runs`
  - `GET /api/v1/clearing/runs/:id`
- [ ] Each run writes an `AuditLog` row with floors, ceilings, rejected constraints, and the clearing price
- [ ] React view: Admin Observability dashboard at `/auctions` (1440px, 16px cards)
- [ ] Jest tests for price, quantity, grade mismatch, and transit-window rejection

---

## 6. MFS escrow and financial ledger (full implementation)

- [ ] Models: `EscrowLock`, `LedgerEntry` (append-only), `BufferFund`, `DisputeCase`
- [ ] Service `services/escrowService.js`:
  - lock buyer funds on a matched clearing (bKash / Nagad sandbox flags, not live APIs)
  - track buffer fund
  - partial refund into a dispute pool
  - farmer advance payout from locked funds minus buffer
- [ ] Controller + routes under `/api/v1/escrow`
- [ ] Every state change writes an `AuditLog` row and a `LedgerEntry`
- [ ] React view at `/financial`
- [ ] Jest tests for lock, advance payout, and partial refund

---

## 7. OpenStreetMap hubs and OSRM transit surcharge (full implementation)

- [ ] Extend hub data with Dhaka neighborhood pickup hubs (Dhanmondi, Mirpur, Uttara) plus lat/lng already on `Hub`
- [ ] Service `services/routingService.js`:
  - call the public OSRM demo route API for distance and duration
  - compute a transit surcharge in BDT from km
  - allocate listing kg against hub `available_capacity_kg`
- [ ] Controller + routes under `/api/v1/logistics`
- [ ] React view at `/pickup-map` with a hub selector and surcharge preview
- [ ] Jest test for the surcharge formula with a mocked OSRM response

---

## 8. Integration pass

- [ ] One script or test that seeds, runs a clearing, locks escrow, and requests a hub surcharge
- [ ] Confirm audit log contains the clearing run and the escrow transition
- [ ] Confirm the four nav routes render: Marketplace, Pickup Hubs, Double Auction, Escrow
