from fastapi import FastAPI

from app.routers import accounts, admin, auth, sales

app = FastAPI(title="Balbaa Portal API")
app.include_router(auth.router)
app.include_router(admin.router)
app.include_router(sales.router)
app.include_router(accounts.router)


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}
