from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app import models  # noqa: F401  (registra los modelos en Base)
from app.config import settings
from app.database import Base, engine
from app.routers import areas, catalogos, conteos, movimientos, pedidos, precios, stock


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Base de inicio: crea las tablas si no existen.
    # Más adelante se reemplaza por migraciones con Alembic.
    Base.metadata.create_all(bind=engine)
    yield


app = FastAPI(title="Inventario Acuasan", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(catalogos.router)
app.include_router(areas.router)
app.include_router(precios.router)
app.include_router(movimientos.router)
app.include_router(stock.router)
app.include_router(conteos.router)
app.include_router(pedidos.router)


@app.get("/health")
def health():
    return {"status": "ok"}
