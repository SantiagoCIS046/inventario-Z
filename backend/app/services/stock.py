"""Cálculo de stock.

Stock teórico = cantidad del último conteo físico
              + entradas posteriores
              - salidas posteriores
              + ajustes posteriores (pueden ser negativos)
"""

from datetime import datetime
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Conteo, ConteoDetalle, Movimiento, Pedido, PedidoLinea, TipoMovimiento

ZERO = Decimal("0")


def ultimo_conteo(db: Session, producto_id: int) -> tuple[Decimal, datetime | None]:
    """Cantidad física y fecha del último conteo que incluyó el producto."""
    fila = db.execute(
        select(ConteoDetalle.cantidad_fisica, Conteo.fecha)
        .join(Conteo, Conteo.id == ConteoDetalle.conteo_id)
        .where(ConteoDetalle.producto_id == producto_id)
        .order_by(Conteo.fecha.desc(), Conteo.id.desc())
        .limit(1)
    ).first()
    if fila is None:
        return ZERO, None
    return fila.cantidad_fisica, fila.fecha


def movimientos_desde(db: Session, producto_id: int, desde: datetime | None) -> list[Movimiento]:
    consulta = select(Movimiento).where(Movimiento.producto_id == producto_id)
    if desde is not None:
        consulta = consulta.where(Movimiento.fecha > desde)
    return list(db.scalars(consulta).all())


def efecto(movimiento: Movimiento) -> Decimal:
    """Cuánto suma (+) o resta (-) el movimiento al stock."""
    if movimiento.tipo == TipoMovimiento.SALIDA:
        return -movimiento.cantidad
    return movimiento.cantidad


def stock_teorico(db: Session, producto_id: int) -> Decimal:
    base, desde = ultimo_conteo(db, producto_id)
    total = base
    for movimiento in movimientos_desde(db, producto_id, desde):
        total += efecto(movimiento)
    return total


def ultimo_costo_pedido(db: Session, producto_id: int) -> Decimal | None:
    """Costo unitario del producto en el pedido más reciente. None si nunca se pidió."""
    return db.scalar(
        select(PedidoLinea.costo_unitario)
        .join(Pedido, Pedido.id == PedidoLinea.pedido_id)
        .where(PedidoLinea.producto_id == producto_id)
        .order_by(Pedido.fecha.desc(), Pedido.id.desc())
        .limit(1)
    )


def salidas_desde(db: Session, producto_id: int, desde: datetime | None) -> Decimal:
    """Total despachado desde una fecha (consumo del período)."""
    return sum(
        (
            m.cantidad
            for m in movimientos_desde(db, producto_id, desde)
            if m.tipo == TipoMovimiento.SALIDA
        ),
        ZERO,
    )
