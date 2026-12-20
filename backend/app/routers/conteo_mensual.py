from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Conteo, ConteoDetalle, Producto
from app.schemas import ConteoMensualIn
from app.services.stock import limites_periodo, periodo_cerrado

router = APIRouter(prefix="/api/conteos/mensual", tags=["conteo mensual"])


@router.put("/{periodo}/{producto_id}")
def fijar_conteo_mensual(periodo: str, producto_id: int, data: ConteoMensualIn, db: Session = Depends(get_db)):
    """Guarda el conteo físico de un producto para el mes. Se puede corregir hasta el cierre."""
    limites_periodo(periodo)
    if periodo_cerrado(db, periodo):
        raise HTTPException(status_code=409, detail=f"El periodo {periodo} ya está cerrado")
    if db.get(Producto, producto_id) is None:
        raise HTTPException(status_code=400, detail="El producto no existe")

    conteo = db.scalar(select(Conteo).where(Conteo.periodo == periodo))
    if conteo is None:
        conteo = Conteo(periodo=periodo)
        db.add(conteo)
        db.flush()

    detalle = db.scalar(
        select(ConteoDetalle).where(
            ConteoDetalle.conteo_id == conteo.id,
            ConteoDetalle.producto_id == producto_id,
        )
    )
    if detalle is None:
        db.add(ConteoDetalle(conteo_id=conteo.id, producto_id=producto_id, cantidad_fisica=data.cantidad_fisica))
    else:
        detalle.cantidad_fisica = data.cantidad_fisica

    db.commit()
    return {"periodo": periodo, "producto_id": producto_id, "cantidad_fisica": data.cantidad_fisica}
