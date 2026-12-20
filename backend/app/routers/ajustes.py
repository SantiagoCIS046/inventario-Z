from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Ajuste
from app.schemas import AjusteIn
from app.services.operaciones import registrar_ajuste

router = APIRouter(prefix="/api/ajustes", tags=["ajustes"])


@router.get("")
def listar_ajustes(db: Session = Depends(get_db)):
    ajustes = db.scalars(select(Ajuste).order_by(Ajuste.fecha.desc(), Ajuste.id.desc()).limit(500)).all()
    return [
        {"id": a.id, "fecha": a.fecha, "producto": a.producto.nombre, "cantidad": a.cantidad, "motivo": a.motivo}
        for a in ajustes
    ]


@router.post("", status_code=201)
def crear_ajuste(data: AjusteIn, db: Session = Depends(get_db)):
    """Corrección documentada del stock facturado. No se edita ni se borra después."""
    return registrar_ajuste(db, data)
