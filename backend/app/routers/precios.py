from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import PrecioProveedor, Producto, Proveedor
from app.schemas import PrecioIn, PrecioOut

router = APIRouter(prefix="/api/precios", tags=["precios"])


@router.get("", response_model=list[PrecioOut])
def listar_precios(db: Session = Depends(get_db)):
    return db.scalars(select(PrecioProveedor).order_by(PrecioProveedor.producto_id)).all()


@router.put("", response_model=PrecioOut)
def guardar_precio(data: PrecioIn, db: Session = Depends(get_db)):
    """Crea o actualiza el costo unitario de un producto con un proveedor."""
    if db.get(Producto, data.producto_id) is None:
        raise HTTPException(status_code=400, detail="El producto no existe")
    if db.get(Proveedor, data.proveedor_id) is None:
        raise HTTPException(status_code=400, detail="El proveedor no existe")

    precio = db.scalar(
        select(PrecioProveedor).where(
            PrecioProveedor.producto_id == data.producto_id,
            PrecioProveedor.proveedor_id == data.proveedor_id,
        )
    )
    if precio is None:
        precio = PrecioProveedor(
            producto_id=data.producto_id,
            proveedor_id=data.proveedor_id,
            costo_unitario=data.costo_unitario,
        )
        db.add(precio)
    else:
        precio.costo_unitario = data.costo_unitario

    db.commit()
    db.refresh(precio)
    return precio
