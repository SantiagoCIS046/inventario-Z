"""Cálculos de stock, periodos y costos.

Stock actual (en vivo) = cantidad del último conteo + entradas - salidas + ajustes posteriores.

Conciliación mensual para un periodo [inicio, fin):
    saldo inicial  = stock al comienzo del mes
    stock teórico  = saldo inicial + recibido - despachado + ajustes del mes
    diferencia     = conteo físico del mes - stock teórico
"""

import re
from datetime import datetime
from decimal import Decimal

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import (
    Conteo,
    ConteoDetalle,
    Movimiento,
    Pedido,
    PedidoLinea,
    PrecioProveedor,
    TipoMovimiento,
)

ZERO = Decimal("0")
_PATRON_PERIODO = re.compile(r"^\d{4}-(0[1-9]|1[0-2])$")


def limites_periodo(periodo: str) -> tuple[datetime, datetime]:
    """Devuelve el inicio (incluido) y fin (excluido) de un periodo AAAA-MM."""
    if not _PATRON_PERIODO.match(periodo):
        raise HTTPException(status_code=400, detail="El periodo debe tener formato AAAA-MM")
    anio, mes = (int(x) for x in periodo.split("-"))
    inicio = datetime(anio, mes, 1)
    fin = datetime(anio + 1, 1, 1) if mes == 12 else datetime(anio, mes + 1, 1)
    return inicio, fin


def ultimo_conteo(
    db: Session, producto_id: int, antes_de: datetime | None = None
) -> tuple[Decimal, datetime | None]:
    """Cantidad física y fecha del último conteo que incluyó el producto."""
    consulta = (
        select(ConteoDetalle.cantidad_fisica, Conteo.fecha)
        .join(Conteo, Conteo.id == ConteoDetalle.conteo_id)
        .where(ConteoDetalle.producto_id == producto_id)
    )
    if antes_de is not None:
        consulta = consulta.where(Conteo.fecha < antes_de)
    fila = db.execute(consulta.order_by(Conteo.fecha.desc(), Conteo.id.desc()).limit(1)).first()
    if fila is None:
        return ZERO, None
    return fila.cantidad_fisica, fila.fecha


def movimientos_entre(
    db: Session, producto_id: int, desde: datetime | None, hasta: datetime | None = None
) -> list[Movimiento]:
    consulta = select(Movimiento).where(Movimiento.producto_id == producto_id)
    if desde is not None:
        consulta = consulta.where(Movimiento.fecha > desde)
    if hasta is not None:
        consulta = consulta.where(Movimiento.fecha < hasta)
    return list(db.scalars(consulta).all())


def efecto(movimiento: Movimiento) -> Decimal:
    """Cuánto suma (+) o resta (-) el movimiento al stock."""
    if movimiento.tipo == TipoMovimiento.SALIDA:
        return -movimiento.cantidad
    return movimiento.cantidad


def stock_teorico(db: Session, producto_id: int) -> Decimal:
    """Stock actual en vivo."""
    base, desde = ultimo_conteo(db, producto_id)
    total = base
    for movimiento in movimientos_entre(db, producto_id, desde):
        total += efecto(movimiento)
    return total


def saldo_al(db: Session, producto_id: int, inicio: datetime) -> Decimal:
    """Stock que tenía el producto justo antes de `inicio`."""
    base, desde = ultimo_conteo(db, producto_id, antes_de=inicio)
    total = base
    for movimiento in movimientos_entre(db, producto_id, desde, hasta=inicio):
        total += efecto(movimiento)
    return total


def suma_periodo(db: Session, producto_id: int, inicio: datetime, fin: datetime) -> dict[str, Decimal]:
    """Totales por tipo de movimiento dentro del periodo."""
    filas = db.execute(
        select(Movimiento.tipo, func.sum(Movimiento.cantidad))
        .where(
            Movimiento.producto_id == producto_id,
            Movimiento.fecha >= inicio,
            Movimiento.fecha < fin,
        )
        .group_by(Movimiento.tipo)
    ).all()
    totales = {"entrada": ZERO, "salida": ZERO, "ajuste": ZERO}
    for tipo, total in filas:
        totales[tipo.value] = total or ZERO
    return totales


def salidas_desde(db: Session, producto_id: int, desde: datetime | None) -> Decimal:
    """Total despachado desde una fecha (consumo del período)."""
    return sum(
        (
            m.cantidad
            for m in movimientos_entre(db, producto_id, desde)
            if m.tipo == TipoMovimiento.SALIDA
        ),
        ZERO,
    )


def referencia_compra(db: Session, producto_id: int) -> tuple[int | None, Decimal | None]:
    """Proveedor y costo unitario de referencia.

    Usa el último pedido del producto. Si nunca se pidió, usa el primer precio registrado.
    """
    fila = db.execute(
        select(Pedido.proveedor_id, PedidoLinea.costo_unitario)
        .join(PedidoLinea, PedidoLinea.pedido_id == Pedido.id)
        .where(PedidoLinea.producto_id == producto_id)
        .order_by(Pedido.fecha.desc(), Pedido.id.desc())
        .limit(1)
    ).first()
    if fila is not None:
        return fila.proveedor_id, fila.costo_unitario

    precio = db.scalar(
        select(PrecioProveedor)
        .where(PrecioProveedor.producto_id == producto_id)
        .order_by(PrecioProveedor.id)
        .limit(1)
    )
    if precio is not None:
        return precio.proveedor_id, precio.costo_unitario
    return None, None
