# ShashyaSetu integrated UI update

This update adds a consistent authenticated application shell inspired by the supplied reference: deep-green left navigation, pale-green top header, white content surfaces, responsive crop-card marketplace layout, and role-filtered navigation.

Existing API-backed feature pages and server routes are retained rather than replaced with static mock screens. The project still requires MongoDB and the environment variables in `.env.example`; third-party services and model weights require their own setup. See `START-HERE.md` for local startup and demo credentials.

## Important scope note
This UI pass does not certify every listed workflow as production-ready. OTP delivery is local/demo unless an SMS provider is configured; payments are simulated; weather and disease integrations depend on provider credentials/model weights. Run `npm test` and `npm run build` after installing dependencies and configuring MongoDB. Fix any failing workflow tests before presenting the corresponding feature as complete.
