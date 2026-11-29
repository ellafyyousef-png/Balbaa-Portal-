from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+psycopg://balbaa:balbaa@localhost:5432/balbaa"
    secret_key: str = "change-me"
    jwt_algorithm: str = "HS256"
    access_token_hours: int = 12
    cors_origins: list[str] = ["http://localhost:5173"]


settings = Settings()
