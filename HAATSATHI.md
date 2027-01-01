# HaatSathi in ShashyaSetu BD

## Run the main application

1. Keep MongoDB running on port 27017. Use Node.js 24 and an internet connection for the first installation.
2. Extract the complete ZIP to a new folder. Open **START-WINDOWS.cmd** beside **server.js**. The existing first-run setup installs dependencies, initializes the sample database, builds React and starts the server. It also attempts to download the optional crop scanner model.
3. Open [the main login](http://127.0.0.1:5000/login), sign in as **01711000001** and choose **HaatSathi** on the farmer dashboard or sidebar.
4. Keep the terminal open. Reopen **START-WINDOWS.cmd** or run `npm.cmd start` from the project directory on subsequent launches. Keep the generated `.env` private and in place. It identifies the same MongoDB database across restarts.

A new folder without an existing .env starts with a new local demo database. If the team already uses a configured installation, retain its .env and database. Never share those credentials. To update such an installation, merge the source changes, run `npm.cmd ci`, `npm.cmd --prefix frontend ci`, `npm.cmd run build`, then `npm.cmd start`. Keep sample data commands confined to demo databases.

## Quick presentation

Leave the defaults at Mahasthan, Red Tomato, grade A, Saturday, 08:00. Select a quantity and click **Find best Haat** each time. The previous result clears when you edit any field.

| Quantity | Suggested market | Estimated take-home amount |
| --- | --- | ---: |
| 100 kg | Mahasthan Haat | BDT 5,215.22 |
| 1,000 kg | Shibganj Haat | BDT 50,993.10 |
| 2,500 kg | Mokamtala Haat | BDT 123,129.45 |

These are first-run sample results. The normal backend ranks open markets reachable in time, estimates the effect of supply on the selling price and subtracts transport, commission and fees. Other dates, visits, quotes and sales can change the outcome.

Open **How was this calculated?** for the breakdown. **Confirm visit** saves the selection for this farmer, date, crop and grade. A new confirmation for the same date, crop and grade updates that plan. A confirmation does not reserve produce or make a payment.

The farmer menu contains only **Trip planner**. The screen can still use a farmer's available listing to fill in the crop, grade and quantity.

## Demo data and team integration

- The regular `npm.cmd run demo` setup also seeds HaatSathi. The separate `npm.cmd run seed:haat` command can refresh expired sample quotations and add the next four Saturdays in an existing demo database. Use this only for demo data. Prices normally expire after seven days. Existing visits and custom market configurations are preserved.
- The main server, database connection, login, permissions, APIs, ranking service, listings and receipt workflows are unchanged. The normal demo reservations are available for the hub manager to issue. There is no second server or practice launcher.
- The farmer dashboard description and planner use the regular /haat route. HaatSathi, inspections, receipts, freshness and crop scanning start in English. Their language switch works for those sections without changing the saved language on other pages.
- For the Haat tests, run `node --test tests/haat.test.js tests/haatDemo.test.js`. The second test file checks sample market selection and preservation of customized settings.
