# Backend

## Run locally
```bash
cd backend
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env          # then edit SECRET_KEY and DATABASE_URL
alembic upgrade head          # create tables
python -m app.create_admin 1 "Admin"   # first admin, asks for a password
python -m app.create_admin --reset 1      # admin forgot the password: set a new one
uvicorn app.main:app --reload
```
Open http://localhost:8000/docs to try `/auth/login` and `/auth/me`.

Or with Docker from the repo root: `docker compose up --build`.

## Tests
```bash
cd backend && pytest -q
```
