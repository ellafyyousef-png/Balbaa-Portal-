from fastapi import FastAPI

from app.routers import accounts, admin, auth, beauty, decisions, sales, settings, structure

app = FastAPI(title="Balbaa Portal API")
app.include_router(auth.router)
app.include_router(admin.router)
app.include_router(sales.router)
app.include_router(accounts.router)
app.include_router(structure.router)
app.include_router(decisions.router)
app.include_router(settings.router)
app.include_router(beauty.router)


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}
