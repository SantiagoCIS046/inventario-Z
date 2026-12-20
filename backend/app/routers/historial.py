from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Ajuste, DespachoDiario, FacturaEntrada

router = APIRouter(prefix="/api", tags=["historial"])


@router.get("/historial")
def historial(producto_id: int | None = None, limite: int = 200, db: Session = Depends(get_db)):
    """Todas las entradas, salidas y ajustes en orden cronológico inverso.

    Sirve para identificar a qué dependencia salió un material o de qué factura viene una entrada.
    """
    eventos = []

    facturas = select(FacturaEntrada)
    despachos = select(DespachoDiario)
    ajustes = select(Ajuste)
    if producto_id is not None:
        facturas = facturas.where(FacturaEntrada.producto_id == producto_id)
        despachos = despachos.where(DespachoDiario.producto_id == producto_id)
        ajustes = ajustes.where(Ajuste.producto_id == producto_id)

    for f in db.scalars(facturas.order_by(FacturaEntrada.fecha.desc(), FacturaEntrada.id.desc()).limit(limite)):
        eventos.append({
            "tipo": "entrada", "fecha": f.fecha, "producto": f.producto.nombre,
            "cantidad": f.cantidad, "detalle": f"Factura {f.numero_factura} · {f.proveedor.nombre}",
            "negativos_cruzados": f.negativos_cruzados, "dependencia": f.dependencia.nombre,
            "_orden": (f.fecha, f.id, 0),
        })
    for d in db.scalars(despachos.order_by(DespachoDiario.fecha.desc(), DespachoDiario.id.desc()).limit(limite)):
        eventos.append({
            "tipo": "salida", "fecha": d.fecha, "producto": d.producto.nombre,
            "cantidad": -d.cantidad, "detalle": d.nota or "Despacho diario",
            "negativos_cruzados": None, "dependencia": d.dependencia.nombre,
            "es_negativo": d.es_negativo, "_orden": (d.fecha, d.id, 1),
        })
    for a in db.scalars(ajustes.order_by(Ajuste.fecha.desc(), Ajuste.id.desc()).limit(limite)):
        eventos.append({
            "tipo": "ajuste", "fecha": a.fecha, "producto": a.producto.nombre,
            "cantidad": a.cantidad, "detalle": a.motivo, "negativos_cruzados": None,
            "dependencia": a.producto.dependencia.nombre, "_orden": (a.fecha, a.id, 2),
        })

    eventos.sort(key=lambda e: e["_orden"], reverse=True)
    for e in eventos:
        del e["_orden"]
    return eventos[:limite]
