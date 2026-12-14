from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Movimiento, Pedido, PedidoLinea, PrecioProveedor, Proveedor, TipoMovimiento
from app.schemas import PedidoIn

router = APIRouter(prefix="/api/pedidos", tags=["pedidos"])


def _serializar(pedido: Pedido) -> dict:
    lineas = [
        {
            "producto_id": linea.producto_id,
            "nombre": linea.producto.nombre,
            "cantidad": linea.cantidad,
            "costo_unitario": linea.costo_unitario,
            "subtotal": linea.cantidad * linea.costo_unitario,
        }
        for linea in pedido.lineas
    ]
    return {
        "id": pedido.id,
        "fecha": pedido.fecha,
        "estado": pedido.estado,
        "proveedor_id": pedido.proveedor_id,
        "proveedor": pedido.proveedor.nombre,
        "lineas": lineas,
        "total": sum((l["subtotal"] for l in lineas), Decimal("0")),
    }


@router.get("")
def listar_pedidos(db: Session = Depends(get_db)):
    pedidos = db.scalars(select(Pedido).order_by(Pedido.fecha.desc(), Pedido.id.desc())).all()
    return [_serializar(p) for p in pedidos]


@router.post("", status_code=201)
def crear_pedido(data: PedidoIn, db: Session = Depends(get_db)):
    """Crea un pedido a un proveedor. El costo se toma del precio registrado para ese proveedor."""
    proveedor = db.get(Proveedor, data.proveedor_id)
    if proveedor is None:
        raise HTTPException(status_code=400, detail="El proveedor no existe")
    if not data.lineas:
        raise HTTPException(status_code=400, detail="El pedido no tiene líneas")

    ids = [linea.producto_id for linea in data.lineas]
    if len(set(ids)) != len(ids):
        raise HTTPException(status_code=400, detail="Hay productos repetidos en el pedido")

    pedido = Pedido(proveedor_id=proveedor.id)
    for linea in data.lineas:
        if linea.cantidad <= 0:
            raise HTTPException(status_code=400, detail="La cantidad debe ser mayor a cero")
        precio = db.scalar(
            select(PrecioProveedor).where(
                PrecioProveedor.producto_id == linea.producto_id,
                PrecioProveedor.proveedor_id == proveedor.id,
            )
        )
        if precio is None:
            raise HTTPException(
                status_code=400,
                detail=f"El proveedor {proveedor.nombre} no tiene precio para el producto {linea.producto_id}",
            )
        pedido.lineas.append(
            PedidoLinea(
                producto_id=linea.producto_id,
                cantidad=linea.cantidad,
                costo_unitario=precio.costo_unitario,
            )
        )

    db.add(pedido)
    db.commit()
    db.refresh(pedido)
    return _serializar(pedido)


@router.post("/{pedido_id}/recibir")
def recibir_pedido(pedido_id: int, db: Session = Depends(get_db)):
    """Marca el pedido como recibido y registra las entradas en bodega con su costo."""
    pedido = db.get(Pedido, pedido_id)
    if pedido is None:
        raise HTTPException(status_code=404, detail="El pedido no existe")
    if pedido.estado != "pendiente":
        raise HTTPException(status_code=400, detail="El pedido ya fue recibido")

    for linea in pedido.lineas:
        db.add(
            Movimiento(
                producto_id=linea.producto_id,
                tipo=TipoMovimiento.ENTRADA,
                cantidad=linea.cantidad,
                proveedor_id=pedido.proveedor_id,
                costo_unitario=linea.costo_unitario,
                observacion=f"Pedido #{pedido.id}",
            )
        )
    pedido.estado = "recibido"
    db.commit()
    db.refresh(pedido)
    return _serializar(pedido)
