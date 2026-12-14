from collections import Counter
from datetime import datetime
from decimal import Decimal

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Conteo, Producto, Proveedor
from app.services.stock import limites_periodo, referencia_compra, saldo_al, suma_periodo

router = APIRouter(prefix="/api", tags=["inventario"])

ZERO = Decimal("0")
ESTADOS = ["OK", "SALIDA", "SOBRANTE", "PENDIENTE"]


def _estado(fisico, diferencia) -> str:
    if fisico is None:
        return "PENDIENTE"
    if diferencia == 0:
        return "OK"
    return "SALIDA" if diferencia < 0 else "SOBRANTE"


@router.get("/inventario")
def inventario_mensual(mes: str | None = None, db: Session = Depends(get_db)):
    """Conciliación de un mes: recibido, despachado, stock teórico, conteo físico y estado.

    El stock teórico parte del saldo que existía al inicio del mes. Si no se envía `mes`,
    se usa el mes actual.
    """
    periodo = mes or datetime.now().strftime("%Y-%m")
    inicio, fin = limites_periodo(periodo)

    conteo = db.scalar(select(Conteo).where(Conteo.periodo == periodo))
    fisicos = {d.producto_id: d.cantidad_fisica for d in conteo.detalles} if conteo else {}

    filas = []
    for p in db.scalars(select(Producto).order_by(Producto.nombre)).all():
        suma = suma_periodo(db, p.id, inicio, fin)
        saldo = saldo_al(db, p.id, inicio)
        teorico = saldo + suma["entrada"] - suma["salida"] + suma["ajuste"]

        fisico = fisicos.get(p.id)
        diferencia = fisico - teorico if fisico is not None else None

        proveedor_id, costo = referencia_compra(db, p.id)
        proveedor = db.get(Proveedor, proveedor_id) if proveedor_id else None
        cantidad_valorizada = fisico if fisico is not None else teorico

        filas.append(
            {
                "producto_id": p.id,
                "nombre": p.nombre,
                "unidad": p.unidad,
                "area": p.area.nombre if p.area else None,
                "categoria": p.categoria.nombre,
                "proveedor": proveedor.nombre if proveedor else None,
                "stock_minimo": p.stock_minimo,
                "saldo_inicial": saldo,
                "recibido": suma["entrada"],
                "despachado": suma["salida"],
                "ajuste": suma["ajuste"],
                "stock_teorico": teorico,
                "conteo_fisico": fisico,
                "diferencia": diferencia,
                "estado": _estado(fisico, diferencia),
                "costo_unitario": costo,
                "valor": cantidad_valorizada * costo if costo is not None else None,
                "bajo_minimo": cantidad_valorizada <= p.stock_minimo,
            }
        )

    estados = Counter(f["estado"] for f in filas)
    totales = {
        "valor": sum((f["valor"] for f in filas if f["valor"] is not None), ZERO),
        "recibido": sum((f["recibido"] for f in filas), ZERO),
        "despachado": sum((f["despachado"] for f in filas), ZERO),
        "estados": {estado: estados.get(estado, 0) for estado in ESTADOS},
    }
    return {"periodo": periodo, "filas": filas, "totales": totales}
