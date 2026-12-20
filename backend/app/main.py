from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError

from app.config import settings
from app.routers import (
    ajustes,
    catalogos,
    cierres,
    conteo_mensual,
    dependencias,
    despachos,
    edicion,
    facturas,
    historial,
    inventario,
    pedidos,
    precios,
    stock,
)

# El esquema se maneja con Alembic: el contenedor aplica las migraciones antes de arrancar.
app = FastAPI(title="Inventario Acuasan")


@app.exception_handler(IntegrityError)
async def conflicto_de_datos(request: Request, exc: IntegrityError):
    """Traduce violaciones de unicidad o de llaves foráneas en un 409 legible."""
    return JSONResponse(
        status_code=409,
        content={
            "detail": "Conflicto con los datos existentes: el nombre ya existe "
            "o el registro está relacionado con otros",
        },
    )

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(catalogos.router)
app.include_router(dependencias.router)
app.include_router(precios.router)
app.include_router(facturas.router)
app.include_router(despachos.router)
app.include_router(ajustes.router)
app.include_router(historial.router)
app.include_router(stock.router)
app.include_router(pedidos.router)
app.include_router(inventario.router)
app.include_router(cierres.router)
app.include_router(conteo_mensual.router)
app.include_router(edicion.router)


@app.get("/health")
def health():
    return {"status": "ok"}
