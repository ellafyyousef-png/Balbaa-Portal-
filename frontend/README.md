# Frontend

React + Vite + TypeScript, Arabic first (RTL). All API calls live in `src/api.ts`.

## Run locally
1. Start the backend first (see `backend/README.md`), on http://localhost:8000.
2. Then:
```bash
cd frontend
npm install
npm run dev
```
Open http://localhost:5173. The dev server forwards `/api/*` to the backend, so no CORS setup is needed.
If the backend runs elsewhere: `VITE_API_TARGET=http://host:port npm run dev`.

## Screens so far
- Sign in (employee code + password) → profile card with role and how many branches you can see.
