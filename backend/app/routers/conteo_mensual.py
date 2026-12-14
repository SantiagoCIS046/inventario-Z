from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Conteo, ConteoDetalle, Producto
from app.services.stock import limites_periodo

router = APIRouter(prefix="/api/conteos/mensual", tags=["conteo mensual"])


class ConteoMensualIn(BaseModel):
    cantidad_fisica: Decimal


@router.put("/{periodo}/{producto_id}")
def fijar_conteo_mensual(
    periodo: str,
    producto_id: int,
    data: ConteoMensualIn,
    db: Session = Depends(get_db),
):
    """Guarda el conteo físico de un producto para un mes. Si ya existe, lo reemplaza."""
    limites_periodo(periodo)  # valida el formato
    if data.cantidad_fisica < 0:
        raise HTTPException(status_code=400, detail="El conteo físico no puede ser negativo")
    if db.get(Producto, producto_id) is None:
        raise HTTPException(status_code=400, detail="El producto no existe")

    conteo = db.scalar(select(Conteo).where(Conteo.periodo == periodo))
    if conteo is None:
        conteo = Conteo(periodo=periodo, observacion=f"Conteo {periodo}")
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
