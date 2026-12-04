from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings as app_settings
from app.routers import accounts, admin, auth, beauty, decisions, password_requests, reports, sales, settings, structure

app = FastAPI(title="Balbaa Portal API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=app_settings.cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(auth.router)
app.include_router(admin.router)
app.include_router(sales.router)
app.include_router(accounts.router)
app.include_router(structure.router)
app.include_router(decisions.router)
app.include_router(settings.router)
app.include_router(beauty.router)
app.include_router(reports.router)
app.include_router(password_requests.router)
app.include_router(password_requests.admin_router)


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}
