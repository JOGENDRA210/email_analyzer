Fraud Dashboard

Overview
- Endpoint: GET /api/complaints/dashboard (requires authentication)
- Client: `client/src/components/FraudDashboard.jsx`
- Server helper: `server/utils/postgres.js` -> `getFraudDashboardAnalytics`

Quick start (dev)
```powershell
# start server
npm run dev --workspace server
# start client
npm run dev --workspace client
```

Notes
- Ollama may not be available locally; health check will report Ollama as unavailable but the dashboard will still return empty analytics when Postgres is reachable.
- The dashboard UI is lightweight and dependency-free; consider adding charting libs for richer visuals.
