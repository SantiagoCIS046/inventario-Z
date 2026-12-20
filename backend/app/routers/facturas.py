from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import FacturaEntrada
from app.schemas import FacturaIn
from app.services.operaciones import registrar_factura
from app.services.stock import limites_periodo

router = APIRouter(prefix="/api/facturas", tags=["facturas"])


@router.get("")
def listar_facturas(mes: str | None = None, db: Session = Depends(get_db)):
    consulta = select(FacturaEntrada).order_by(FacturaEntrada.fecha.desc(), FacturaEntrada.id.desc())
    if mes is not None:
        inicio, fin = limites_periodo(mes)
        consulta = consulta.where(FacturaEntrada.fecha >= inicio, FacturaEntrada.fecha < fin)
    lineas = db.scalars(consulta.limit(500)).all()
    return [
        {
            "id": l.id,
            "numero_factura": l.numero_factura,
            "fecha": l.fecha,
            "proveedor_id": l.proveedor_id,
            "dependencia_id": l.dependencia_id,
            "producto_id": l.producto_id,
            "producto": l.producto.nombre,
            "cantidad": l.cantidad,
            "costo_unitario": l.costo_unitario,
            "negativos_cruzados": l.negativos_cruzados,
            "pedido_id": l.pedido_id,
        }
        for l in lineas
    ]


@router.post("", status_code=201)
def crear_factura(data: FacturaIn, db: Session = Depends(get_db)):
    """Registra una factura. Liquida primero los negativos pendientes de cada producto."""
    return registrar_factura(db, data)
