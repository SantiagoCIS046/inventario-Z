"""Operaciones que cambian el inventario. Cada una es una transacción atómica (BEGIN/COMMIT o ROLLBACK).

Reglas de la especificación que implementa este módulo:
- Aislamiento por dependencia: un producto solo entra o sale por su dependencia (validado en servidor).
- Despacho: si supera el stock facturado, solo se permite marcando el faltante como negativo.
- Factura: primero liquida los negativos pendientes del producto; el remanente entra al stock facturado.
- Costo promedio ponderado (CPP) al entrar mercancía facturada.
- Periodos cerrados: no admiten movimientos con fecha de ese mes.
"""

from collections.abc import Iterator
from contextlib import contextmanager
from datetime import date
from decimal import ROUND_HALF_UP, Decimal

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    Ajuste,
    CierreDetalle,
    CierreMensual,
    Conteo,
    Cuadrilla,
    DespachoDiario,
    Dependencia,
    EstadoPedido,
    FacturaEntrada,
    Pedido,
    PedidoLinea,
    PrecioProveedor,
    Producto,
    Proveedor,
)
from app.services.stock import (
    exigir_periodo_abierto,
    filas_periodo,
    limites_periodo,
    periodo_cerrado,
    referencia_costo,
    resumen_filas,
)

CENTAVO = Decimal("0.01")


def _cent(valor: Decimal) -> Decimal:
    return valor.quantize(CENTAVO, rounding=ROUND_HALF_UP)


@contextmanager
def transaccion(db: Session) -> Iterator[None]:
    """Confirma si todo sale bien; si algo falla, revierte todo el bloque."""
    try:
        yield
        db.commit()
    except Exception:
        db.rollback()
        raise


def _bloquear_productos(db: Session, ids: list[int]) -> dict[int, Producto]:
    """Bloquea las filas de productos (en orden de id) para que dos operaciones no se pisen."""
    filas = db.scalars(
        select(Producto).where(Producto.id.in_(ids)).order_by(Producto.id).with_for_update()
    ).all()
    return {p.id: p for p in filas}


def _sin_repetidos(ids: list[int], mensaje: str) -> None:
    if len(set(ids)) != len(ids):
        raise HTTPException(status_code=400, detail=mensaje)


def nuevo_costo_promedio(stock_actual: Decimal, costo_actual: Decimal | None,
                         cantidad: Decimal, costo_factura: Decimal) -> Decimal:
    """CPP = (Valor actual + Valor factura) / (Unidades actuales + Unidades factura)."""
    if stock_actual <= 0 or costo_actual is None:
        return _cent(costo_factura)
    total = stock_actual + cantidad
    return _cent((stock_actual * costo_actual + cantidad * costo_factura) / total)


# ---------------------------------------------------------------- Facturas (Paso 2)

def registrar_factura(db: Session, datos) -> dict:
    proveedor = db.get(Proveedor, datos.proveedor_id)
    if proveedor is None:
        raise HTTPException(status_code=400, detail="El proveedor no existe")
    if not datos.lineas:
        raise HTTPException(status_code=400, detail="La factura no tiene líneas")
    ids = [linea.producto_id for linea in datos.lineas]
    _sin_repetidos(ids, "Hay productos repetidos en la factura")
    fecha = datos.fecha or date.today()
    exigir_periodo_abierto(db, fecha)

    if db.scalar(
        select(FacturaEntrada.id).where(
            FacturaEntrada.proveedor_id == proveedor.id,
            FacturaEntrada.numero_factura == datos.numero_factura,
        ).limit(1)
    ) is not None:
        raise HTTPException(status_code=409, detail=f"La factura {datos.numero_factura} ya fue registrada")

    pedido = None
    if datos.pedido_id is not None:
        pedido = db.get(Pedido, datos.pedido_id)
        if pedido is None:
            raise HTTPException(status_code=404, detail="El pedido no existe")
        if pedido.estado != EstadoPedido.VERIFICADO_CONTRATO.value:
            raise HTTPException(
                status_code=400,
                detail=f"El pedido {pedido.numero_orden} debe estar verificado contra contrato antes de facturarse",
            )
        if pedido.proveedor_id != proveedor.id:
            raise HTTPException(status_code=400, detail="La factura y el pedido son de proveedores distintos")
        en_pedido = {linea.producto_id for linea in pedido.lineas}
        if not set(ids) <= en_pedido:
            raise HTTPException(status_code=400, detail="La factura incluye productos que no están en el pedido")

    productos = _bloquear_productos(db, ids)
    if len(productos) != len(ids):
        raise HTTPException(status_code=400, detail="Hay productos que no existen")

    with transaccion(db):
        resultado = []
        for linea in datos.lineas:
            p = productos[linea.producto_id]
            if p.dependencia_id != linea.dependencia_id:
                raise HTTPException(
                    status_code=400,
                    detail=f"'{p.nombre}' pertenece a otra dependencia; no puede ingresar por esta",
                )
            if linea.cantidad <= 0:
                raise HTTPException(status_code=400, detail="La cantidad debe ser mayor a cero")
            if linea.costo_unitario < 0:
                raise HTTPException(status_code=400, detail="El costo unitario no puede ser negativo")

            cruzados = min(linea.cantidad, p.cantidad_negativos)
            remanente = linea.cantidad - cruzados
            if remanente > 0:
                p.costo_promedio = nuevo_costo_promedio(
                    p.stock_facturado, p.costo_promedio, remanente, linea.costo_unitario
                )
                p.stock_facturado += remanente
            p.cantidad_negativos -= cruzados

            db.add(
                FacturaEntrada(
                    numero_factura=datos.numero_factura,
                    fecha=fecha,
                    proveedor_id=proveedor.id,
                    dependencia_id=linea.dependencia_id,
                    producto_id=p.id,
                    pedido_id=pedido.id if pedido else None,
                    cantidad=linea.cantidad,
                    costo_unitario=linea.costo_unitario,
                    negativos_cruzados=cruzados,
                )
            )
            resultado.append(
                {
                    "producto_id": p.id,
                    "nombre": p.nombre,
                    "cantidad": linea.cantidad,
                    "negativos_cruzados": cruzados,
                    "ingresa_a_stock": remanente,
                    "stock_facturado": p.stock_facturado,
                    "cantidad_negativos": p.cantidad_negativos,
                    "costo_promedio": p.costo_promedio,
                }
            )
        if pedido is not None:
            pedido.estado = EstadoPedido.FACTURADO.value

    return {"numero_factura": datos.numero_factura, "proveedor": proveedor.nombre, "fecha": fecha, "lineas": resultado}


# ---------------------------------------------------------------- Despachos (Paso 3)

def registrar_despacho(db: Session, datos) -> dict:
    dependencia = db.get(Dependencia, datos.dependencia_id)
    if dependencia is None:
        raise HTTPException(status_code=400, detail="La dependencia no existe")
    fecha = datos.fecha or date.today()
    exigir_periodo_abierto(db, fecha)
    if datos.cantidad <= 0:
        raise HTTPException(status_code=400, detail="La cantidad debe ser mayor a cero")
    if datos.cuadrilla_id is not None:
        cuadrilla = db.get(Cuadrilla, datos.cuadrilla_id)
        if cuadrilla is None or cuadrilla.dependencia_id != dependencia.id:
            raise HTTPException(status_code=400, detail="La cuadrilla no pertenece a esta dependencia")

    productos = _bloquear_productos(db, [datos.producto_id])
    p = productos.get(datos.producto_id)
    if p is None:
        raise HTTPException(status_code=400, detail="El producto no existe")
    if p.dependencia_id != dependencia.id:
        raise HTTPException(
            status_code=400,
            detail=f"'{p.nombre}' pertenece a otra dependencia; no puede despacharse a {dependencia.nombre}",
        )

    costo = referencia_costo(db, p)
    if costo is None:
        raise HTTPException(
            status_code=400,
            detail=f"'{p.nombre}' no tiene costo: registre una factura o un precio de proveedor primero",
        )

    disponible = p.stock_facturado
    negativa = Decimal("0")
    if datos.cantidad > disponible:
        if not datos.confirmar_negativo:
            raise HTTPException(
                status_code=400,
                detail=(
                    f"Stock facturado insuficiente de '{p.nombre}': disponible {disponible}. "
                    "Si el material existe físicamente sin factura, confirme el faltante como negativo"
                ),
            )
        negativa = datos.cantidad - disponible

    with transaccion(db):
        p.stock_facturado -= datos.cantidad - negativa
        p.cantidad_negativos += negativa
        despacho = DespachoDiario(
            fecha=fecha,
            dependencia_id=dependencia.id,
            cuadrilla_id=datos.cuadrilla_id,
            producto_id=p.id,
            cantidad=datos.cantidad,
            cantidad_negativa=negativa,
            es_negativo=negativa > 0,
            costo_unitario=costo,
            costo_total=_cent(datos.cantidad * costo),
            nota=datos.nota,
        )
        db.add(despacho)
    db.refresh(despacho)
    return {
        "id": despacho.id,
        "fecha": despacho.fecha,
        "dependencia": dependencia.nombre,
        "producto": p.nombre,
        "cantidad": despacho.cantidad,
        "cantidad_negativa": despacho.cantidad_negativa,
        "es_negativo": despacho.es_negativo,
        "costo_total": despacho.costo_total,
        "stock_facturado": p.stock_facturado,
        "cantidad_negativos": p.cantidad_negativos,
    }


# ---------------------------------------------------------------- Ajustes

def registrar_ajuste(db: Session, datos) -> dict:
    fecha = datos.fecha or date.today()
    exigir_periodo_abierto(db, fecha)
    if datos.cantidad == 0:
        raise HTTPException(status_code=400, detail="El ajuste no puede ser cero")
    productos = _bloquear_productos(db, [datos.producto_id])
    p = productos.get(datos.producto_id)
    if p is None:
        raise HTTPException(status_code=400, detail="El producto no existe")
    if p.stock_facturado + datos.cantidad < 0:
        raise HTTPException(
            status_code=400,
            detail=f"El ajuste dejaría el stock de '{p.nombre}' en negativo ({p.stock_facturado + datos.cantidad})",
        )
    with transaccion(db):
        p.stock_facturado += datos.cantidad
        db.add(Ajuste(fecha=fecha, producto_id=p.id, cantidad=datos.cantidad, motivo=datos.motivo))
    return {"producto": p.nombre, "cantidad": datos.cantidad, "stock_facturado": p.stock_facturado}


# ---------------------------------------------------------------- Pedidos (Paso 1)

def _precio_pactado(db: Session, producto_id: int, proveedor_id: int) -> Decimal | None:
    return db.scalar(
        select(PrecioProveedor.costo_unitario).where(
            PrecioProveedor.producto_id == producto_id,
            PrecioProveedor.proveedor_id == proveedor_id,
        )
    )


def _total(pedido: Pedido) -> Decimal:
    return sum((linea.cantidad * linea.costo_unitario for linea in pedido.lineas), Decimal("0"))


def _estado_inicial(total: Decimal, minimo: Decimal) -> str:
    return EstadoPedido.PENDIENTE.value if total >= minimo else EstadoPedido.ACUMULANDO.value


def _agregar_lineas(db: Session, pedido: Pedido, lineas) -> None:
    ids = [linea.producto_id for linea in lineas]
    _sin_repetidos(ids, "Hay productos repetidos en el pedido")
    existentes = {linea.producto_id: linea for linea in pedido.lineas}
    for linea in lineas:
        if linea.cantidad <= 0:
            raise HTTPException(status_code=400, detail="La cantidad debe ser mayor a cero")
        costo = _precio_pactado(db, linea.producto_id, pedido.proveedor_id)
        if costo is None:
            raise HTTPException(
                status_code=400,
                detail=f"El proveedor no tiene precio pactado para el producto {linea.producto_id}",
            )
        if linea.producto_id in existentes:
            existentes[linea.producto_id].cantidad = linea.cantidad
            existentes[linea.producto_id].costo_unitario = costo
        else:
            pedido.lineas.append(PedidoLinea(producto_id=linea.producto_id, cantidad=linea.cantidad, costo_unitario=costo))


def crear_pedido(db: Session, datos) -> Pedido:
    proveedor = db.get(Proveedor, datos.proveedor_id)
    if proveedor is None:
        raise HTTPException(status_code=400, detail="El proveedor no existe")
    if not datos.lineas:
        raise HTTPException(status_code=400, detail="El pedido no tiene líneas")
    with transaccion(db):
        pedido = Pedido(proveedor_id=proveedor.id, estado=EstadoPedido.ACUMULANDO.value)
        db.add(pedido)
        db.flush()
        _agregar_lineas(db, pedido, datos.lineas)
        db.flush()
        pedido.numero_orden = f"OP-{pedido.id:06d}"
        pedido.estado = _estado_inicial(_total(pedido), proveedor.monto_minimo_pedido)
    db.refresh(pedido)
    return pedido


def agregar_lineas_pedido(db: Session, pedido: Pedido, lineas) -> Pedido:
    if pedido.estado != EstadoPedido.ACUMULANDO.value:
        raise HTTPException(status_code=400, detail="Solo se pueden modificar pedidos en ACUMULANDO")
    with transaccion(db):
        _agregar_lineas(db, pedido, lineas)
        db.flush()
    db.refresh(pedido)
    return pedido


def emitir_pedido(db: Session, pedido: Pedido) -> Pedido:
    """ACUMULANDO -> PENDIENTE, solo si el monto alcanza el mínimo del proveedor."""
    if pedido.estado != EstadoPedido.ACUMULANDO.value:
        raise HTTPException(status_code=400, detail=f"El pedido ya está en estado {pedido.estado}")
    minimo = pedido.proveedor.monto_minimo_pedido
    total = _total(pedido)
    if total < minimo:
        raise HTTPException(
            status_code=400,
            detail=f"Monto insuficiente: faltan {minimo - total} para el mínimo de {pedido.proveedor.nombre}",
        )
    with transaccion(db):
        pedido.estado = EstadoPedido.PENDIENTE.value
    db.refresh(pedido)
    return pedido


def verificar_contrato(db: Session, pedido: Pedido) -> Pedido:
    """PENDIENTE -> VERIFICADO_CONTRATO: precios y referencia de contrato deben coincidir con lo pactado."""
    if pedido.estado != EstadoPedido.PENDIENTE.value:
        raise HTTPException(status_code=400, detail=f"Solo un pedido PENDIENTE puede verificarse (estado {pedido.estado})")
    if not pedido.proveedor.contrato_ref:
        raise HTTPException(status_code=400, detail="El proveedor no tiene referencia de contrato registrada")
    diferencias = []
    for linea in pedido.lineas:
        pactado = _precio_pactado(db, linea.producto_id, pedido.proveedor_id)
        if pactado is None or pactado != linea.costo_unitario:
            diferencias.append(linea.producto.nombre)
    if diferencias:
        raise HTTPException(
            status_code=400,
            detail="El costo del pedido no coincide con el contrato en: " + ", ".join(diferencias),
        )
    with transaccion(db):
        pedido.estado = EstadoPedido.VERIFICADO_CONTRATO.value
    db.refresh(pedido)
    return pedido


# ---------------------------------------------------------------- Cierre mensual (Paso 4)

def cerrar_periodo(db: Session, periodo: str) -> CierreMensual:
    limites_periodo(periodo)
    if periodo_cerrado(db, periodo):
        raise HTTPException(status_code=409, detail=f"El periodo {periodo} ya está cerrado")
    if db.scalar(select(Conteo.id).where(Conteo.periodo == periodo)) is None:
        raise HTTPException(status_code=400, detail=f"No hay conteo físico para {periodo}")

    filas = filas_periodo(db, periodo)
    faltan = [f["nombre"] for f in filas if f["conteo_fisico"] is None]
    if faltan:
        raise HTTPException(
            status_code=400,
            detail="Falta el conteo físico de: " + ", ".join(faltan[:20]) + (" …" if len(faltan) > 20 else ""),
        )

    resumen = resumen_filas(filas)
    with transaccion(db):
        cierre = CierreMensual(
            mes_periodo=periodo,
            valor_total_bodega=resumen["valor_bodega"],
            total_negativos=resumen["total_negativos"],
            valor_negativos=resumen["valor_negativos"],
        )
        for f in filas:
            cierre.detalles.append(
                CierreDetalle(
                    producto_id=f["producto_id"],
                    nombre=f["nombre"],
                    categoria=f["categoria"],
                    dependencia=f["dependencia"],
                    proveedor=f["proveedor"],
                    unidad=f["unidad"],
                    stock_minimo=f["stock_minimo"],
                    saldo_inicial=f["saldo_inicial"],
                    recibido=f["recibido"],
                    despachado=f["despachado"],
                    ajuste=f["ajuste"],
                    stock_teorico=f["stock_teorico"],
                    cantidad_negativos=f["cantidad_negativos"],
                    conteo_fisico=f["conteo_fisico"],
                    diferencia=f["diferencia"],
                    estado=f["estado"],
                    costo_unitario=f["costo_unitario"],
                    valor=f["valor"],
                    valor_negativos=f["valor_negativos"],
                )
            )
        db.add(cierre)
    db.refresh(cierre)
    return cierre
