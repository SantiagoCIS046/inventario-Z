from decimal import Decimal

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Producto
from app.services.stock import referencia_costo

router = APIRouter(prefix="/api", tags=["stock"])

ZERO = Decimal("0")


@router.get("/stock")
def stock_actual(db: Session = Depends(get_db)):
    """Stock en vivo. stock_teorico = stock facturado - negativos (material sin factura)."""
    filas = []
    for p in db.scalars(select(Producto).order_by(Producto.nombre)).all():
        filas.append(
            {
                "producto_id": p.id,
                "nombre": p.nombre,
                "dependencia": p.dependencia.nombre,
                "categoria": p.categoria.nombre,
                "unidad": p.unidad,
                "stock_facturado": p.stock_facturado,
                "cantidad_negativos": p.cantidad_negativos,
                "stock_teorico": p.stock_facturado - p.cantidad_negativos,
                "costo_promedio": p.costo_promedio,
                "stock_minimo": p.stock_minimo,
                "bajo_minimo": p.stock_facturado <= p.stock_minimo,
            }
        )
    return filas


@router.get("/reposicion")
def reposicion(db: Session = Depends(get_db)):
    """Productos en o bajo el mínimo, con cantidad sugerida y proveedor principal."""
    filas = []
    for p in db.scalars(select(Producto).order_by(Producto.nombre)).all():
        if p.stock_facturado > p.stock_minimo and p.cantidad_negativos == 0:
            continue
        sugerida = max(p.despacho_mensual + p.stock_minimo - p.stock_facturado, ZERO) + p.cantidad_negativos
        costo = referencia_costo(db, p)
        filas.append(
            {
                "producto_id": p.id,
                "nombre": p.nombre,
                "dependencia": p.dependencia.nombre,
                "unidad": p.unidad,
                "stock_facturado": p.stock_facturado,
                "cantidad_negativos": p.cantidad_negativos,
                "stock_minimo": p.stock_minimo,
                "cantidad_sugerida": sugerida,
                "proveedor": p.proveedor.nombre if p.proveedor else None,
                "costo_unitario": costo,
                "costo_estimado": costo * sugerida if costo is not None else None,
            }
        )
    return filas
