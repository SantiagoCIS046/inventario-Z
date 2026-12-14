from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.routers import areas, catalogos, conteos, edicion, movimientos, pedidos, precios, stock

# El esquema se maneja con Alembic: el contenedor aplica las migraciones antes de arrancar.
app = FastAPI(title="Inventario Acuasan")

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
app.include_router(edicion.router)


@app.get("/health")
def health():
    return {"status": "ok"}
