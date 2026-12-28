# ShashyaSetu BD | Module 3 and crop disease finder

**CSE471 · Group 5 · 22301034 · Sarker Tanvir Siddique**

## Module 3 demo copy

Use this copy for items 5 and 6. The only application code changed from the team ZIP is services/settlement.js. The monitor now reads the signed inspection records independently of marketplace visibility. It requires verified approvals for all linked batches before suggesting a price. Pool and auction inspection rules remain as merged by the team. Two existing tests expect stricter approval rules for those flows and still fail.

**Rehearse using DEMO-RES2 with buyer 01811000002. Save DEMO-RES1 with buyer 01811000001 for your presentation.** Each receipt can be confirmed only once. Use a fresh extraction for the presentation if the demo data is more than 24 hours old. A new folder without an existing .env creates its own demo database. Leave the old one intact.

## Small download edition

The project installs the 111 MB local model from Hugging Face during first-run and verifies its SHA-256 checksum. Keep the internet connected during setup. The local scanner then runs without the internet. No model subscription is needed.

If Hugging Face is unavailable, the rest of the project still starts. Run `npm.cmd run model:fetch` in a second terminal in the same folder and refresh the scanner. Alternatively, [download the weights](https://huggingface.co/Sams72/crop-disease-models/resolve/e9afe7aec2bb35806f3d020cfd371af2e7c753d1/convnext_tiny.onnx?download=true) and save the file as ml/convnext_tiny.onnx. Run `npm.cmd run model:check` to verify the model.

## Start on Windows

1. Extract the whole ZIP into a new folder on D. Open **ShashyaSetu-Team** in VS Code. The correct folder contains server.js, package.json, frontend and ml.
2. Keep your existing MongoDB running on 127.0.0.1 port 27017. Use the same portable MongoDB terminal as before. If it is already running, leave it alone. Node.js 24 and internet access for npm installation are needed.
3. In the VS Code terminal run the following command. You can also double-click START-WINDOWS.cmd.

~~~powershell
npm.cmd run first-run
~~~

4. Wait for the server message and open [the login screen](http://127.0.0.1:5000/login). Leave the server terminal open. On later runs use **npm.cmd start**. After React edits use **npm.cmd run build** and restart.
5. With no .env file the setup creates a unique demo database and local secrets. Existing databases stay untouched. Re-running preserves the existing .env. To use an existing installation instead, keep its .env, including HISTORY_KEY, JWT_SECRET and MONGO_URI, and run npm.cmd ci, npm.cmd --prefix frontend ci, npm.cmd run db:check, npm.cmd run build and npm.cmd start separately. Only run the demo seed on a database intended for demonstration.

| Role | Login phone | Start here |
| --- | --- | --- |
| Farmer | 01711000001 | Crop Disease Finder |
| Hub manager | 01911000002 | Freshness Monitor or Price Receipts & Delivery |
| Buyer | 01811000001 | Marketplace or Price Receipts & Delivery |
| Admin | 01911000001 | Escrow & Financial Ledger |

The project uses the team's phone-only demo login and simulated payments. Keep it on a trusted local machine. Use a normal browser window for the hub and an InPrivate window for the buyer. Tabs in one window share the same login.

## Demo 1 · Delivery confirmation and disputes

1. As hub manager, open Price Receipts & Delivery. Under Ready to issue, find DEMO-RES1 (Diamond Potato, 200 kg at BDT 36/kg, gross BDT 7,200). Issue the QR receipt with the default fees. Find the issued receipt and press **Generate delivery OTP**. Give the code to the buyer at handover. No SMS service is used.
2. As buyer 01811000001, open Price Receipts & Delivery, refresh and enter the six digits. The code expires in five minutes. Five wrong attempts block the current code. Replacement invalidates the previous code. Success records the server time and prevents replay.
3. Open **Report a delivery issue**. Describe the issue and attach a JPEG or PNG up to 2 MB. Location is optional and requires permission on localhost or HTTPS. Submit once. Only use dummy evidence for class.
4. The hub refreshes, checks the timestamp, description, photo and optional coordinates, enters a review outcome and resolves the dispute. If a dispute came before confirmation, issue a new OTP after review. The farmer's payout decision is separate.
5. For the retail version, the buyer opens Marketplace, chooses the approved retail Red Tomato DEMO-LIST00006, adds 1 kg and submits a simulated payment with the default valid wallet. Both roles use **Retail deliveries** on the receipts page. The hub can settle in Escrow & Financial Ledger only after confirmation and closure of any dispute. A resolved dispute does not issue a refund automatically. Retail disputes must be filed before settlement while funds remain held. One delivery dispute is supported per record.

## Demo 2 · Freshness

The hub dashboard shows the number of lots needing attention and refreshes every 30 seconds. Filter Freshness Monitor by hub, urgency or lock. Fresh demo data includes a four-day-old tomato at BDT 50/kg. A 20% suggestion gives BDT 40/kg. A matching demo buyer bids BDT 42/kg for 25 kg. The price-locked potato has no markdown. Age advances with real time. After the tomato's review date the card calls for reinspection instead.

These are harvest-age estimates using configurable code rules. Watch suggests 10% and Urgent 20% for approved, unlocked stock. Reinspection overrides resale suggestions. Matching uses crop, grade, delivery window, preferred origin, bid price and remaining demand. Locked pools, confirmed reservations and cleared prices conservatively protect a whole lot. The monitor cannot rewrite prices or make a sale. The team's marketplace treats inspection as optional. The monitor applies its own approval check to recommendations.

## Demo 3 · Local and external scans

Open **Crop Disease Finder** as farmer, hub manager or admin. Choose a crop, upload a JPEG or PNG up to 5 MB and press the scan button. Use a single plant in focus. Only the signed-in user's latest 20 saved results are shown. Scan history stores result details and timestamps. The uploaded crop image is processed in memory. Dispute evidence is stored separately.

- **Local model** uses the downloaded ConvNeXt-Tiny ONNX model. It runs on the Node server CPU, with no Python, GPU, API key or online inference needed. Choose Tomato and use [this PlantVillage early blight example](https://raw.githubusercontent.com/spMohanty/PlantVillage-Dataset/master/raw/color/Tomato___Early_blight/0012b9d2-2130-4a06-a834-b1f3af34f57e___RS_Erly.B%208389.JPG) or a photo of your own. It covers 37 classes across tomato, mango, rice and potato. Potato classes mainly concern tubers. The local model checks crop consistency and flags weak results. A classifier can still give a confident answer on an unrelated image.
- **Pl@ntNet API** uses a free developer key. [Sign up](https://my.plantnet.org/signup), generate the key in account settings and open the .env beside server.js. Replace the empty PLANTNET_API_KEY line as shown below. Save it, press Ctrl+C to stop the server and run npm.cmd start. Refresh the browser. Choose Pl@ntNet API, select a crop, choose a photo, check consent and press Scan with Pl@ntNet. The result identifies the provider and shows remaining requests when supplied. Check [coverage](https://identify.plantnet.org/diseases-and-pests/explore/hosts) before presenting. Use the local model for rice if external coverage is unclear.

~~~dotenv
PLANTNET_API_KEY=replace_this_with_your_key
~~~

The public [free plan](https://my.plantnet.org/pricing) currently allows 500 identifications per day shared across the account. The external route strips photo metadata, sends the image to [Pl@ntNet](https://my.plantnet.org/doc/api/diseases) and reads ranked matches. The selected crop is a user note in external mode. A failed external request shows an error and cannot generate a local result. Do not commit .env, put the key in React or show it during a presentation.

Describe the implementation as integration of a pretrained local model and an external REST API. To demonstrate the API, run an actual external scan and show its provider label. A model score is a suggestion. It never changes batch grades, approvals or payouts.

## Code guide

| Task | Files and entry points |
| --- | --- |
| Pages and permissions | frontend/src/App.jsx, frontend/src/components/Dashboard.jsx, server.js |
| OTP and evidence | frontend/src/views/Receipts.jsx (Handover, Evidence), routes/receiptRoutes.js, controllers/receiptController.js (code, deliver, dispute, resolve), models/handoverFields.js |
| Retail and payment | frontend/src/views/MarketplaceView.jsx (AddRetail), CartCheckoutView.jsx, FinancialLedgerView.jsx, controllers/commerceController.js (settleOrder) |
| Monitoring | services/settlement.js (freshness, monitor), frontend/src/views/Receipts.jsx (Freshness) |
| Crop scanner | frontend/src/views/CropDoctor.jsx, routes/cropDoctorRoutes.js, services/cropDoctor.js (photoBuffer, rank, local, external), models/CropScan.js |
| Model and tests | ml/calibration.json, ml/source.json, tests/cropDoctor.test.js, tests/merged.test.js |

## Where to point during the viva

In VS Code press Ctrl+P and enter one of the paths below, including the line number.

| Demonstration | Jump to | Explain |
| --- | --- | --- |
| Delivery code | controllers/receiptController.js:93 | The server generates a six-digit code, stores its keyed hash and sets a five-minute expiry. |
| Delivery confirmation | controllers/receiptController.js:104 | The buyer must own the receipt. Five failures block the code. Successful confirmation saves the time and removes the code. |
| Photo and optional location | frontend/src/views/Receipts.jsx:99 | The buyer can submit evidence without granting location permission. |
| Dispute and review | controllers/receiptController.js:135 | The server timestamps the complaint. The hub records the outcome at line 170. |
| Freshness rules | services/settlement.js:76 | Compare whole days since harvest with each crop's review window. |
| Approval and price locks | services/settlement.js:115 | Read the signed inspection records, then check locked pools, confirmed reservations and cleared auction prices. |
| Alternative buyers | services/settlement.js:161 | Match outstanding bids on crop, grade, delivery window, origin and bid price. |
| Hub alert and filters | frontend/src/components/Dashboard.jsx:98 and frontend/src/views/Receipts.jsx:323 | The dashboard and monitor refresh every 30 seconds. |

## Troubleshooting

- Connection refused on 27017 means MongoDB needs to be running. Start it and repeat npm.cmd run first-run. Run npm.cmd run db:check to check connectivity and history signatures.
- Connection refused on 5000 means the Express server is stopped or still starting. Check the VS Code terminal. Do not open the React index file directly.
- Run npm.cmd run model:check to verify the downloaded model checksum and CPU runtime. For a missing model use npm.cmd run model:fetch. For a damaged file, move the damaged model out of ml and retry the download. On Windows use 64-bit Node 24 and install the Microsoft Visual C++ x64 runtime if the native runtime fails to load.
- For a source-only Git checkout the large ONNX file is ignored. First-run restores the pinned weights if absent. Keep ml/source.json and ml/calibration.json in the repository.
- Run npm.cmd test with local MongoDB active. Tests use temporary databases. External provider tests use simulated responses, consume no credits and cannot verify a real API key.
