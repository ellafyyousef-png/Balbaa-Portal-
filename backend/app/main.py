from fastapi import FastAPI

from app.routers import admin, auth, decisions, sales

app = FastAPI(title="Balbaa Portal API")
app.include_router(auth.router)
app.include_router(admin.router)
app.include_router(sales.router)
app.include_router(decisions.router)


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}
