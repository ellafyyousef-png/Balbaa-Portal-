from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.routers import admin, auth, decisions, sales

app = FastAPI(title="Balbaa Portal API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(auth.router)
app.include_router(admin.router)
app.include_router(sales.router)
app.include_router(decisions.router)


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}
