from decimal import Decimal

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Producto
from app.services.stock import stock_teorico, ultimo_costo_pedido

router = APIRouter(prefix="/api", tags=["stock"])

ZERO = Decimal("0")


@router.get("/stock")
def stock_general(db: Session = Depends(get_db)):
    productos = db.scalars(select(Producto).order_by(Producto.nombre)).all()
    filas = []
    for p in productos:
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


@router.get("/valorizacion")
def valorizacion(db: Session = Depends(get_db)):
    """Valor del inventario: stock teórico × costo del último pedido de cada producto.

    Los productos que nunca se han pedido quedan sin costo y no suman al total.
    """
    filas = []
    total = ZERO
    for p in db.scalars(select(Producto).order_by(Producto.nombre)).all():
        stock = stock_teorico(db, p.id)
        costo = ultimo_costo_pedido(db, p.id)
        valor = stock * costo if costo is not None else None
        if valor is not None:
            total += valor
        filas.append(
            {
                "producto_id": p.id,
                "nombre": p.nombre,
                "categoria": p.categoria.nombre,
                "stock_teorico": stock,
                "costo_ultimo_pedido": costo,
                "valor": valor,
            }
        )
    return {"productos": filas, "total": total}


@router.get("/reposicion")
def reposicion(db: Session = Depends(get_db)):
    """Productos en o bajo el mínimo, con cantidad sugerida y precios por proveedor."""
    resultado = []
    for p in db.scalars(select(Producto).order_by(Producto.nombre)).all():
        stock = stock_teorico(db, p.id)
        if stock > p.stock_minimo:
            continue
        sugerida = max(p.despacho_mensual + p.stock_minimo - stock, ZERO)
        resultado.append(
            {
                "producto_id": p.id,
                "nombre": p.nombre,
                "stock_teorico": stock,
                "stock_minimo": p.stock_minimo,
                "cantidad_sugerida": sugerida,
                "proveedores": [
                    {
                        "proveedor_id": precio.proveedor_id,
                        "proveedor": precio.proveedor.nombre,
                        "costo_unitario": precio.costo_unitario,
                        "costo_sugerido": precio.costo_unitario * sugerida,
                    }
                    for precio in p.precios
                ],
            }
        )
    return resultado
