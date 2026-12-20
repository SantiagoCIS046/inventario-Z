from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Pedido
from app.schemas import PedidoIn, PedidoLineaIn
from app.services.operaciones import (
    agregar_lineas_pedido,
    crear_pedido,
    emitir_pedido,
    verificar_contrato,
)
from app.services.stock import bolsa_acumulacion

router = APIRouter(prefix="/api", tags=["pedidos"])


def _serializar(pedido: Pedido) -> dict:
    lineas = [
        {
            "producto_id": l.producto_id,
            "nombre": l.producto.nombre,
            "cantidad": l.cantidad,
            "costo_unitario": l.costo_unitario,
            "subtotal": l.cantidad * l.costo_unitario,
        }
        for l in pedido.lineas
    ]
    return {
        "id": pedido.id,
        "numero_orden": pedido.numero_orden,
        "fecha": pedido.fecha,
        "estado": pedido.estado,
        "proveedor_id": pedido.proveedor_id,
        "proveedor": pedido.proveedor.nombre,
        "monto_minimo": pedido.proveedor.monto_minimo_pedido,
        "lineas": lineas,
        "total": sum((l["subtotal"] for l in lineas), 0),
    }


def _obtener(db: Session, pedido_id: int) -> Pedido:
    pedido = db.get(Pedido, pedido_id)
    if pedido is None:
        raise HTTPException(status_code=404, detail="El pedido no existe")
    return pedido


@router.get("/pedidos")
def listar_pedidos(estado: str | None = None, db: Session = Depends(get_db)):
    consulta = select(Pedido).order_by(Pedido.fecha.desc(), Pedido.id.desc())
    if estado is not None:
        consulta = consulta.where(Pedido.estado == estado)
    return [_serializar(p) for p in db.scalars(consulta).all()]


@router.post("/pedidos", status_code=201)
def nuevo_pedido(data: PedidoIn, db: Session = Depends(get_db)):
    """Crea el pedido. Queda ACUMULANDO si no alcanza el monto mínimo del proveedor."""
    return _serializar(crear_pedido(db, data))


@router.get("/pedidos/{pedido_id}")
def obtener_pedido(pedido_id: int, db: Session = Depends(get_db)):
    return _serializar(_obtener(db, pedido_id))


@router.post("/pedidos/{pedido_id}/lineas")
def agregar_lineas(pedido_id: int, lineas: list[PedidoLineaIn], db: Session = Depends(get_db)):
    """Agrega o actualiza líneas de un pedido ACUMULANDO."""
    return _serializar(agregar_lineas_pedido(db, _obtener(db, pedido_id), lineas))


@router.post("/pedidos/{pedido_id}/emitir")
def emitir(pedido_id: int, db: Session = Depends(get_db)):
    """ACUMULANDO -> PENDIENTE, cuando el monto alcanza el mínimo del proveedor."""
    return _serializar(emitir_pedido(db, _obtener(db, pedido_id)))


@router.post("/pedidos/{pedido_id}/verificar-contrato")
def verificar(pedido_id: int, db: Session = Depends(get_db)):
    """PENDIENTE -> VERIFICADO_CONTRATO. Precios y referencia de contrato deben coincidir."""
    return _serializar(verificar_contrato(db, _obtener(db, pedido_id)))


@router.get("/acumulacion")
def acumulacion(db: Session = Depends(get_db)):
    """Bolsa de acumulación para Pedido Mayor: negativos y bajo mínimo, por proveedor, frente al mínimo."""
    return bolsa_acumulacion(db)
