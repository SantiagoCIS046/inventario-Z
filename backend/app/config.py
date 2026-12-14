from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    database_url: str = "postgresql+psycopg://inventario:inventario@localhost:5432/inventario"
    cors_origins: list[str] = ["http://localhost:5173"]


settings = Settings()
