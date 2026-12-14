from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Conteo, ConteoDetalle, Producto
from app.schemas import ConteoIn
from app.services.stock import salidas_desde, stock_teorico, ultimo_conteo

router = APIRouter(prefix="/api/conteos", tags=["conteos"])


@router.get("")
def listar_conteos(db: Session = Depends(get_db)):
    conteos = db.scalars(select(Conteo).order_by(Conteo.fecha.desc(), Conteo.id.desc())).all()
    return [
        {
            "id": c.id,
            "fecha": c.fecha,
            "observacion": c.observacion,
            "productos": len(c.detalles),
        }
        for c in conteos
    ]


@router.post("", status_code=201)
def registrar_conteo(data: ConteoIn, db: Session = Depends(get_db)):
    """Registra un conteo físico y compara contra el stock teórico.

    Devuelve por producto: stock teórico, físico, diferencia (merma/error)
    y el consumo del período (salidas desde el conteo anterior).
    """
    if not data.detalles:
        raise HTTPException(status_code=400, detail="El conteo no tiene productos")

    ids = [d.producto_id for d in data.detalles]
    if len(set(ids)) != len(ids):
        raise HTTPException(status_code=400, detail="Hay productos repetidos en el conteo")

    productos = {
        p.id: p for p in db.scalars(select(Producto).where(Producto.id.in_(ids))).all()
    }
    if len(productos) != len(ids):
        raise HTTPException(status_code=400, detail="Hay productos que no existen")

    conteo = Conteo(observacion=data.observacion)
    resumen = []
    for detalle in data.detalles:
        producto = productos[detalle.producto_id]
        _, desde = ultimo_conteo(db, producto.id)
        teorico = stock_teorico(db, producto.id)
        consumo = salidas_desde(db, producto.id, desde)

        conteo.detalles.append(
            ConteoDetalle(producto_id=producto.id, cantidad_fisica=detalle.cantidad_fisica)
        )
        resumen.append(
            {
                "producto_id": producto.id,
                "nombre": producto.nombre,
                "unidad": producto.unidad,
                "stock_teorico": teorico,
                "cantidad_fisica": detalle.cantidad_fisica,
                "diferencia": detalle.cantidad_fisica - teorico,
                "consumo_periodo": consumo,
                "sin_conteo_previo": desde is None,
            }
        )

    db.add(conteo)
    db.commit()
    db.refresh(conteo)
    return {
        "id": conteo.id,
        "fecha": conteo.fecha,
        "observacion": conteo.observacion,
        "resumen": resumen,
    }
