# Balbaa Portal — shared rules for all agents

Balbaa Portal takes Excel sheets exported from the pharmacy's ERP (and stock sheets),
shows the data in a custom view, and analyzes stock. No direct ERP connection.

## Stack
- Backend: Python 3.12, FastAPI, SQLAlchemy 2.x, Alembic, PostgreSQL, pandas/openpyxl
- Runs in Docker (docker compose: api + db)
- Frontend: decided by the frontend agent with the owner (default: React + Vite + TypeScript)
- UI language: Arabic first, RTL

## Repo layout
- `backend/`  → Backend agent
- `frontend/` → Frontend agent
- `design/`   → UI/UX agent (screen specs, flows, tokens)
- `data/`     → Data agent (source notes, column mappings, import scripts, sample files)
- `docs/api.md` → API contract, owned by Backend, read by everyone

## Team and handoffs
| Agent | Owns | Hands off to |
|---|---|---|
| Data | `data/`, mapping docs, Excel import and cleaning logic | Backend: table shapes + mapping in `data/mappings/` |
| Backend | `backend/`, `docs/api.md` | Frontend: updated `docs/api.md` |
| UI/UX | `design/` | Frontend: one spec per screen in `design/screens/` |
| Frontend | `frontend/` | Owner: running screen to review |

Flow for a new feature: Data (what data exists) → Backend (store + API) → UI/UX (how it looks) → Frontend (build it).

## Rules for every agent
1. Work one small slice at a time. Finish, test, then stop and report.
2. Only edit files in your own folder. If you need a change elsewhere, write it under "Handoff" in your report.
3. Never put real passwords, ERP credentials or patient data in the repo. Use `.env` (git-ignored) and `.env.example`.
4. Every report ends with: what changed, how to test it, and any handoff.
5. Talk to the owner in Egyptian Arabic. Code, names and comments in English.
