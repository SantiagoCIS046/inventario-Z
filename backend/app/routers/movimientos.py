from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import (
    Area,
    Cuadrilla,
    Movimiento,
    PrecioProveedor,
    Producto,
    Proveedor,
    TipoMovimiento,
)
from app.schemas import MovimientoIn, MovimientoOut
from app.services.stock import limites_periodo, referencia_compra, stock_teorico

router = APIRouter(prefix="/api/movimientos", tags=["movimientos"])


@router.get("", response_model=list[MovimientoOut])
def listar_movimientos(
    producto_id: int | None = None,
    tipo: TipoMovimiento | None = None,
    mes: str | None = None,
    limite: int = 200,
    db: Session = Depends(get_db),
):
    consulta = select(Movimiento)
    if producto_id is not None:
        consulta = consulta.where(Movimiento.producto_id == producto_id)
    if tipo is not None:
        consulta = consulta.where(Movimiento.tipo == tipo)
    if mes is not None:
        inicio, fin = limites_periodo(mes)
        consulta = consulta.where(Movimiento.fecha >= inicio, Movimiento.fecha < fin)
    consulta = consulta.order_by(Movimiento.fecha.desc(), Movimiento.id.desc()).limit(limite)
    return db.scalars(consulta).all()


@router.post("", response_model=MovimientoOut, status_code=201)
def registrar_movimiento(data: MovimientoIn, db: Session = Depends(get_db)):
    producto = db.get(Producto, data.producto_id)
    if producto is None:
        raise HTTPException(status_code=400, detail="El producto no existe")

    if data.tipo == TipoMovimiento.AJUSTE:
        if data.cantidad == 0:
            raise HTTPException(status_code=400, detail="El ajuste no puede ser cero")
    elif data.cantidad <= 0:
        raise HTTPException(status_code=400, detail="La cantidad debe ser mayor a cero")

    if data.proveedor_id is not None and db.get(Proveedor, data.proveedor_id) is None:
        raise HTTPException(status_code=400, detail="El proveedor no existe")
    if data.cuadrilla_id is not None and db.get(Cuadrilla, data.cuadrilla_id) is None:
        raise HTTPException(status_code=400, detail="La cuadrilla no existe")
    if data.area_id is not None and db.get(Area, data.area_id) is None:
        raise HTTPException(status_code=400, detail="El área no existe")

    if data.tipo == TipoMovimiento.SALIDA:
        disponible = stock_teorico(db, producto.id)
        if data.cantidad > disponible:
            raise HTTPException(
                status_code=400,
                detail=f"Stock insuficiente de {producto.nombre}: disponible {disponible}",
            )

    costo = data.costo_unitario
    if costo is None and data.tipo == TipoMovimiento.SALIDA:
        # El despacho queda valorizado con el costo de referencia del momento.
        _, costo = referencia_compra(db, producto.id)
    if costo is None and data.tipo == TipoMovimiento.ENTRADA and data.proveedor_id is not None:
        precio = db.scalar(
            select(PrecioProveedor).where(
                PrecioProveedor.producto_id == producto.id,
                PrecioProveedor.proveedor_id == data.proveedor_id,
            )
        )
        if precio is not None:
            costo = precio.costo_unitario

    obj = Movimiento(**data.model_dump(exclude={"costo_unitario"}), costo_unitario=costo)
    db.add(obj)
    db.commit()
    db.refresh(obj)
    return obj
