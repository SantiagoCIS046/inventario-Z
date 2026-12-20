"""Cálculos de conciliación, negativos y acumulación (ver especificación, sección 4 y 5).

Identidades que sostiene el modelo (se cumplen en cada operación):
    stock_teorico = stock_facturado - cantidad_negativos
    Stock Teórico (periodo) = Saldo inicial + Entradas facturadas - Salidas diarias + Ajustes
    Δ = Conteo físico - Stock Teórico

Como las facturas, despachos y ajustes tienen fecha, el saldo de cualquier fecha se
reconstruye desde el estado actual restando los movimientos posteriores a esa fecha.
"""

import re
from dataclasses import dataclass
from datetime import date
from decimal import Decimal

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.models import (
    Ajuste,
    CierreMensual,
    Conteo,
    DespachoDiario,
    FacturaEntrada,
    PrecioProveedor,
    Producto,
    Proveedor,
)

ZERO = Decimal("0")
ESTADOS_FILA = ("NEGATIVO", "OK", "SALIDA", "SOBRANTE", "PENDIENTE")
_PATRON_PERIODO = re.compile(r"^\d{4}-(0[1-9]|1[0-2])$")


def limites_periodo(periodo: str) -> tuple[date, date]:
    """Inicio (incluido) y fin (excluido) de un periodo AAAA-MM."""
    if not _PATRON_PERIODO.match(periodo):
        raise HTTPException(status_code=400, detail="El periodo debe tener formato AAAA-MM")
    anio, mes = (int(x) for x in periodo.split("-"))
    inicio = date(anio, mes, 1)
    fin = date(anio + 1, 1, 1) if mes == 12 else date(anio, mes + 1, 1)
    return inicio, fin


def periodo_de(fecha: date) -> str:
    return fecha.strftime("%Y-%m")


def periodo_cerrado(db: Session, periodo: str) -> bool:
    return db.scalar(select(CierreMensual.id).where(CierreMensual.mes_periodo == periodo)) is not None


def exigir_periodo_abierto(db: Session, fecha: date) -> None:
    """Un movimiento con fecha de un mes cerrado no puede registrarse."""
    periodo = periodo_de(fecha)
    if periodo_cerrado(db, periodo):
        raise HTTPException(
            status_code=409,
            detail=f"El periodo {periodo} ya está cerrado; no se admiten movimientos con esa fecha",
        )


def _suma(db: Session, columna, *condiciones) -> Decimal:
    valor = db.scalar(select(func.coalesce(func.sum(columna), 0)).where(*condiciones))
    return Decimal(valor or 0)


def _rango(columna, desde: date | None, hasta: date | None) -> list:
    condiciones = []
    if desde is not None:
        condiciones.append(columna >= desde)
    if hasta is not None:
        condiciones.append(columna < hasta)
    return condiciones


@dataclass
class Movimientos:
    recibido: Decimal        # cantidad facturada
    despachado: Decimal      # cantidad despachada (incluye negativos)
    ajuste: Decimal          # ajustes con signo
    negativa: Decimal        # parte de despachos que salió como negativo
    cruzados: Decimal        # negativos liquidados por facturas


def movimientos(db: Session, producto_id: int, desde: date | None = None, hasta: date | None = None) -> Movimientos:
    p = producto_id
    return Movimientos(
        recibido=_suma(db, FacturaEntrada.cantidad, FacturaEntrada.producto_id == p,
                       *_rango(FacturaEntrada.fecha, desde, hasta)),
        despachado=_suma(db, DespachoDiario.cantidad, DespachoDiario.producto_id == p,
                         *_rango(DespachoDiario.fecha, desde, hasta)),
        ajuste=_suma(db, Ajuste.cantidad, Ajuste.producto_id == p, *_rango(Ajuste.fecha, desde, hasta)),
        negativa=_suma(db, DespachoDiario.cantidad_negativa, DespachoDiario.producto_id == p,
                       *_rango(DespachoDiario.fecha, desde, hasta)),
        cruzados=_suma(db, FacturaEntrada.negativos_cruzados, FacturaEntrada.producto_id == p,
                       *_rango(FacturaEntrada.fecha, desde, hasta)),
    )


def estado_en_fecha(db: Session, producto: Producto, fecha: date | None) -> tuple[Decimal, Decimal]:
    """(stock teórico, negativos) del producto al inicio de `fecha`. Sin fecha: estado actual."""
    teorico_hoy = producto.stock_facturado - producto.cantidad_negativos
    if fecha is None:
        return teorico_hoy, producto.cantidad_negativos
    m = movimientos(db, producto.id, desde=fecha)
    teorico = teorico_hoy - (m.recibido - m.despachado + m.ajuste)
    negativos = producto.cantidad_negativos - (m.negativa - m.cruzados)
    return teorico, negativos


def clasificar(fisico: Decimal | None, diferencia: Decimal | None, negativos: Decimal) -> str:
    """Semáforo de la tabla de conciliación. Rojo solo para sobrantes."""
    if negativos > 0:
        return "NEGATIVO"
    if fisico is None or diferencia is None:
        return "PENDIENTE"
    if diferencia == 0:
        return "OK"
    return "SALIDA" if diferencia < 0 else "SOBRANTE"


def _nombre(producto: Producto, campo: str) -> str | None:
    objeto = getattr(producto, campo)
    return objeto.nombre if objeto is not None else None


_VACIO = Movimientos(recibido=ZERO, despachado=ZERO, ajuste=ZERO, negativa=ZERO, cruzados=ZERO)


def movimientos_por_producto(db: Session, desde: date | None = None, hasta: date | None = None) -> dict[int, Movimientos]:
    """Lo mismo que `movimientos`, para todo el catálogo: una consulta agrupada por tipo de movimiento."""

    def agrupar(columna, producto_col, *condiciones) -> dict[int, Decimal]:
        filas = db.execute(
            select(producto_col, func.coalesce(func.sum(columna), 0)).where(*condiciones).group_by(producto_col)
        ).all()
        return {pid: Decimal(total or 0) for pid, total in filas}

    recibido = agrupar(FacturaEntrada.cantidad, FacturaEntrada.producto_id,
                       *_rango(FacturaEntrada.fecha, desde, hasta))
    despachado = agrupar(DespachoDiario.cantidad, DespachoDiario.producto_id,
                         *_rango(DespachoDiario.fecha, desde, hasta))
    ajuste = agrupar(Ajuste.cantidad, Ajuste.producto_id, *_rango(Ajuste.fecha, desde, hasta))
    negativa = agrupar(DespachoDiario.cantidad_negativa, DespachoDiario.producto_id,
                       *_rango(DespachoDiario.fecha, desde, hasta))
    cruzados = agrupar(FacturaEntrada.negativos_cruzados, FacturaEntrada.producto_id,
                       *_rango(FacturaEntrada.fecha, desde, hasta))
    ids = set().union(recibido, despachado, ajuste, negativa, cruzados)
    return {
        pid: Movimientos(
            recibido=recibido.get(pid, ZERO),
            despachado=despachado.get(pid, ZERO),
            ajuste=ajuste.get(pid, ZERO),
            negativa=negativa.get(pid, ZERO),
            cruzados=cruzados.get(pid, ZERO),
        )
        for pid in ids
    }


def filas_periodo(db: Session, periodo: str) -> list[dict]:
    """Tabla de conciliación de un periodo calculada desde los movimientos (periodo abierto).

    Usa cuatro consultas agrupadas para todo el catálogo (antes eran unas 15 por producto).
    """
    inicio, fin = limites_periodo(periodo)
    conteo = db.scalar(select(Conteo).where(Conteo.periodo == periodo))
    fisicos = {d.producto_id: d.cantidad_fisica for d in conteo.detalles} if conteo else {}

    desde_inicio = movimientos_por_producto(db, desde=inicio)  # para el saldo al inicio del periodo
    desde_fin = movimientos_por_producto(db, desde=fin)        # para los negativos al cierre
    en_periodo = movimientos_por_producto(db, desde=inicio, hasta=fin)

    productos = db.scalars(
        select(Producto)
        .options(joinedload(Producto.categoria), joinedload(Producto.dependencia), joinedload(Producto.proveedor))
        .order_by(Producto.nombre)
    ).unique().all()

    filas = []
    for p in productos:
        teorico_hoy = p.stock_facturado - p.cantidad_negativos
        m_ini = desde_inicio.get(p.id, _VACIO)
        saldo = teorico_hoy - (m_ini.recibido - m_ini.despachado + m_ini.ajuste)
        m_fin = desde_fin.get(p.id, _VACIO)
        negativos_fin = p.cantidad_negativos - (m_fin.negativa - m_fin.cruzados)
        m = en_periodo.get(p.id, _VACIO)
        teorico = saldo + m.recibido - m.despachado + m.ajuste
        fisico = fisicos.get(p.id)
        diferencia = fisico - teorico if fisico is not None else None
        costo = p.costo_promedio
        filas.append(
            fila(
                producto_id=p.id,
                nombre=p.nombre,
                categoria=p.categoria.nombre,
                dependencia=p.dependencia.nombre,
                proveedor=_nombre(p, "proveedor"),
                unidad=p.unidad,
                stock_minimo=p.stock_minimo,
                saldo_inicial=saldo,
                recibido=m.recibido,
                despachado=m.despachado,
                ajuste=m.ajuste,
                stock_teorico=teorico,
                cantidad_negativos=negativos_fin,
                conteo_fisico=fisico,
                diferencia=diferencia,
                costo_unitario=costo,
            )
        )
    return filas


def fila(**datos) -> dict:
    """Arma una fila de conciliación con sus valores derivados (estado y valores)."""
    fisico = datos["conteo_fisico"]
    diferencia = datos["diferencia"]
    negativos = datos["cantidad_negativos"]
    costo = datos["costo_unitario"]
    datos["estado"] = clasificar(fisico, diferencia, negativos)
    datos["valor"] = fisico * costo if fisico is not None and costo is not None else None
    datos["valor_negativos"] = negativos * costo if costo is not None else None
    return datos


def filas_cierre(detalles) -> list[dict]:
    """Filas tal como quedaron guardadas en un cierre."""
    return [
        fila(
            producto_id=d.producto_id,
            nombre=d.nombre,
            categoria=d.categoria,
            dependencia=d.dependencia,
            proveedor=d.proveedor,
            unidad=d.unidad,
            stock_minimo=d.stock_minimo,
            saldo_inicial=d.saldo_inicial,
            recibido=d.recibido,
            despachado=d.despachado,
            ajuste=d.ajuste,
            stock_teorico=d.stock_teorico,
            cantidad_negativos=d.cantidad_negativos,
            conteo_fisico=d.conteo_fisico,
            diferencia=d.diferencia,
            costo_unitario=d.costo_unitario,
        )
        for d in detalles
    ]


def resumen_filas(filas: list[dict]) -> dict:
    estados = {estado: 0 for estado in ESTADOS_FILA}
    for f in filas:
        estados[f["estado"]] += 1
    return {
        "valor_bodega": sum((f["valor"] for f in filas if f["valor"] is not None), ZERO),
        "valor_negativos": sum((f["valor_negativos"] for f in filas if f["valor_negativos"] is not None), ZERO),
        "total_negativos": sum((f["cantidad_negativos"] for f in filas), ZERO),
        "recibido": sum((f["recibido"] for f in filas), ZERO),
        "despachado": sum((f["despachado"] for f in filas), ZERO),
        "estados": estados,
    }


def referencia_costo(db: Session, producto: Producto) -> Decimal | None:
    """Costo de referencia para valorar despachos sin costo promedio: precio del proveedor principal."""
    if producto.costo_promedio is not None:
        return producto.costo_promedio
    if producto.proveedor_id is not None:
        precio = db.scalar(
            select(PrecioProveedor.costo_unitario).where(
                PrecioProveedor.producto_id == producto.id,
                PrecioProveedor.proveedor_id == producto.proveedor_id,
            )
        )
        if precio is not None:
            return precio
    return None


def bolsa_acumulacion(db: Session) -> list[dict]:
    """Módulo 1: por proveedor, unidades pendientes (negativos + bajo mínimo) y su monto frente al mínimo."""
    resultado = []
    precios = {
        (pp.producto_id, pp.proveedor_id): pp.costo_unitario
        for pp in db.scalars(select(PrecioProveedor)).all()
    }
    for proveedor in db.scalars(select(Proveedor).order_by(Proveedor.nombre)).all():
        items = []
        total = ZERO
        consulta = (
            select(Producto)
            .options(joinedload(Producto.dependencia))
            .where(Producto.proveedor_id == proveedor.id)
            .order_by(Producto.nombre)
        )
        for p in db.scalars(consulta):
            cantidad = p.cantidad_negativos
            if p.stock_facturado <= p.stock_minimo:
                cantidad += max(p.despacho_mensual + p.stock_minimo - p.stock_facturado, ZERO)
            if cantidad <= 0:
                continue
            precio = precios.get((p.id, proveedor.id))
            costo = precio if precio is not None else p.costo_promedio
            subtotal = cantidad * costo if costo is not None else None
            if subtotal is not None:
                total += subtotal
            items.append(
                {
                    "producto_id": p.id,
                    "nombre": p.nombre,
                    "dependencia": p.dependencia.nombre,
                    "cantidad_negativos": p.cantidad_negativos,
                    "cantidad_sugerida": cantidad,
                    "costo_unitario": costo,
                    "subtotal": subtotal,
                }
            )
        minimo = proveedor.monto_minimo_pedido
        resultado.append(
            {
                "proveedor_id": proveedor.id,
                "proveedor": proveedor.nombre,
                "monto_acumulado": total,
                "monto_minimo": minimo,
                "faltante": max(minimo - total, ZERO),
                "alcanza_minimo": total >= minimo,
                "items": items,
            }
        )
    return resultado
