from fastapi import FastAPI

from app.routers import admin, auth

app = FastAPI(title="Balbaa Portal API")
app.include_router(auth.router)
app.include_router(admin.router)


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}
