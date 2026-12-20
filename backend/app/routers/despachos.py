from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import DespachoDiario
from app.schemas import DespachoIn
from app.services.operaciones import registrar_despacho
from app.services.stock import limites_periodo

router = APIRouter(prefix="/api/despachos", tags=["despachos"])


@router.get("")
def listar_despachos(
    dependencia_id: int | None = None,
    mes: str | None = None,
    limite: int = 200,
    db: Session = Depends(get_db),
):
    consulta = select(DespachoDiario).order_by(DespachoDiario.fecha.desc(), DespachoDiario.id.desc())
    if dependencia_id is not None:
        consulta = consulta.where(DespachoDiario.dependencia_id == dependencia_id)
    if mes is not None:
        inicio, fin = limites_periodo(mes)
        consulta = consulta.where(DespachoDiario.fecha >= inicio, DespachoDiario.fecha < fin)
    despachos = db.scalars(consulta.limit(limite)).all()
    return [
        {
            "id": d.id,
            "fecha": d.fecha,
            "dependencia": d.dependencia.nombre,
            "producto": d.producto.nombre,
            "cantidad": d.cantidad,
            "cantidad_negativa": d.cantidad_negativa,
            "es_negativo": d.es_negativo,
            "costo_unitario": d.costo_unitario,
            "costo_total": d.costo_total,
            "nota": d.nota,
        }
        for d in despachos
    ]


@router.post("", status_code=201)
def crear_despacho(data: DespachoIn, db: Session = Depends(get_db)):
    """Registra la entrega diaria. Sin confirmar negativo no puede superar el stock facturado."""
    return registrar_despacho(db, data)
