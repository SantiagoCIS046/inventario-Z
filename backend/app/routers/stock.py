from decimal import Decimal

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Producto, Proveedor
from app.services.stock import referencia_compra, stock_teorico

router = APIRouter(prefix="/api", tags=["stock"])

ZERO = Decimal("0")


@router.get("/stock")
def stock_actual(db: Session = Depends(get_db)):
    """Stock en vivo de cada producto (último conteo + movimientos posteriores)."""
    filas = []
    for p in db.scalars(select(Producto).order_by(Producto.nombre)).all():
        stock = stock_teorico(db, p.id)
        filas.append(
            {
                "producto_id": p.id,
                "nombre": p.nombre,
                "categoria": p.categoria.nombre,
                "unidad": p.unidad,
                "stock_teorico": stock,
                "stock_minimo": p.stock_minimo,
                "bajo_minimo": stock <= p.stock_minimo,
            }
        )
    return filas


@router.get("/reposicion")
def reposicion(db: Session = Depends(get_db)):
    """Productos en o bajo el mínimo, con cantidad sugerida y proveedor de referencia."""
    filas = []
    for p in db.scalars(select(Producto).order_by(Producto.nombre)).all():
        stock = stock_teorico(db, p.id)
        if stock > p.stock_minimo:
            continue
        sugerida = max(p.despacho_mensual + p.stock_minimo - stock, ZERO)
        proveedor_id, costo = referencia_compra(db, p.id)
        proveedor = db.get(Proveedor, proveedor_id) if proveedor_id else None
        filas.append(
            {
                "producto_id": p.id,
                "nombre": p.nombre,
                "unidad": p.unidad,
                "stock_teorico": stock,
                "stock_minimo": p.stock_minimo,
                "cantidad_sugerida": sugerida,
                "proveedor_id": proveedor.id if proveedor else None,
                "proveedor": proveedor.nombre if proveedor else None,
                "costo_unitario": costo,
                "costo_estimado": costo * sugerida if costo is not None else None,
            }
        )
    return filas
