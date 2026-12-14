"""Carga datos de ejemplo para probar la aplicación.

Uso (una sola vez, con la base migrada):
    docker compose run --rm api python -m app.seed

Si ya existen categorías en la base, no hace nada.
"""

from datetime import datetime

from sqlalchemy import select

from app.database import SessionLocal
from app.models import (
    Area,
    Categoria,
    Conteo,
    ConteoDetalle,
    Cuadrilla,
    Movimiento,
    Pedido,
    PedidoLinea,
    PrecioProveedor,
    Producto,
    Proveedor,
    TipoMovimiento,
)

AREAS = ["Acueducto", "Obra Civil", "Mantenimiento", "Seguridad"]

CUADRILLAS = [
    ("Cuadrilla Redes Norte", "Acueducto"),
    ("Cuadrilla Mantenimiento", "Mantenimiento"),
    ("Cuadrilla Obra Civil", "Obra Civil"),
]

PROVEEDORES = ["Ferretería Central", "Pinturas Andina", "Suministros Industriales", "Eléctricos del Valle"]

# nombre, categoría, área, unidad, stock mínimo, despacho mensual, proveedor, costo unitario,
# recibido del mes, despachado del mes, estado del conteo físico (OK, SALIDA, SOBRANTE, PENDIENTE)
PRODUCTOS = [
    ('Tubo PVC 1/2" x 6 m', "Tuberías", "Acueducto", "tubo", 20, 30, "Ferretería Central", 18000, 60, 45, "OK"),
    ('Tubo PVC 3/4" x 6 m', "Tuberías", "Acueducto", "tubo", 10, 15, "Ferretería Central", 24000, 25, 20, "SALIDA"),
    ('Codo PVC 90° 1/2"', "Tuberías", "Acueducto", "unidad", 30, 40, "Ferretería Central", 1500, 80, 60, "SOBRANTE"),
    ("Pegante PVC 1/4 gal", "Tuberías", "Acueducto", "tarro", 6, 6, "Ferretería Central", 18000, 10, 8, "OK"),
    ('Válvula de paso 1/2"', "Válvulas", "Acueducto", "unidad", 5, 8, "Ferretería Central", 35000, 12, 9, "PENDIENTE"),
    ("Bomba de agua 1 HP", "Bombeo", "Acueducto", "unidad", 1, 1, "Suministros Industriales", 650000, 2, 1, "OK"),
    ("Pote de pintura industrial", "Pintura", "Obra Civil", "pote", 5, 8, "Pinturas Andina", 400000, 12, 7, "SALIDA"),
    ("Cemento gris 50 kg", "Construcción", "Obra Civil", "bulto", 10, 20, "Suministros Industriales", 28000, 30, 29, "OK"),
    ("Guantes de carnaza", "Seguridad", "Seguridad", "par", 20, 30, "Suministros Industriales", 12000, 40, 25, "SOBRANTE"),
    ("Casco de seguridad", "Seguridad", "Seguridad", "unidad", 4, 2, "Suministros Industriales", 22000, 3, 1, "OK"),
    ("Cable eléctrico 12 AWG (rollo 100 m)", "Eléctrico", "Mantenimiento", "rollo", 3, 4, "Eléctricos del Valle", 280000, 8, 5, "SALIDA"),
    ("Cinta aislante", "Eléctrico", "Mantenimiento", "rollo", 10, 10, "Eléctricos del Valle", 4500, 25, 14, "PENDIENTE"),
]

# Diferencia que se aplica al teórico para simular cada estado del conteo.
AJUSTE_CONTEO = {"OK": 0, "SALIDA": -2, "SOBRANTE": 3}


def cargar_ejemplo() -> None:
    db = SessionLocal()
    try:
        if db.scalar(select(Categoria.id).limit(1)) is not None:
            print("La base ya tiene datos; no se carga el ejemplo.")
            return

        categorias = {nombre: Categoria(nombre=nombre) for nombre in {p[1] for p in PRODUCTOS}}
        db.add_all(categorias.values())
        areas = {nombre: Area(nombre=nombre) for nombre in AREAS}
        db.add_all(areas.values())
        proveedores = {nombre: Proveedor(nombre=nombre) for nombre in PROVEEDORES}
        db.add_all(proveedores.values())
        db.flush()

        cuadrillas = [Cuadrilla(nombre=nombre, area_id=areas[area].id) for nombre, area in CUADRILLAS]
        db.add_all(cuadrillas)
        db.flush()

        productos = {}
        conteos_pendientes = []
        for i, (nombre, cat, area, unidad, minimo, despacho, prov, costo, recibido, despachado, estado) in enumerate(PRODUCTOS):
            producto = Producto(
                nombre=nombre,
                categoria_id=categorias[cat].id,
                area_id=areas[area].id,
                unidad=unidad,
                stock_minimo=minimo,
                despacho_mensual=despacho,
            )
            db.add(producto)
            db.flush()
            productos[nombre] = producto

            db.add(PrecioProveedor(producto_id=producto.id, proveedor_id=proveedores[prov].id, costo_unitario=costo))
            db.add(
                Movimiento(
                    producto_id=producto.id,
                    tipo=TipoMovimiento.ENTRADA,
                    cantidad=recibido,
                    proveedor_id=proveedores[prov].id,
                    costo_unitario=costo,
                    observacion="Recepción de ejemplo",
                )
            )
            db.add(
                Movimiento(
                    producto_id=producto.id,
                    tipo=TipoMovimiento.SALIDA,
                    cantidad=despachado,
                    cuadrilla_id=cuadrillas[i % len(cuadrillas)].id,
                    costo_unitario=costo,
                    observacion="Despacho de ejemplo",
                )
            )
            if estado != "PENDIENTE":
                teorico = recibido - despachado
                conteos_pendientes.append((producto.id, teorico + AJUSTE_CONTEO[estado]))

        # El conteo se guarda después de los movimientos para que su fecha sea posterior.
        db.commit()

        periodo = datetime.now().strftime("%Y-%m")
        conteo = Conteo(periodo=periodo, observacion="Conteo de ejemplo")
        db.add(conteo)
        db.flush()
        for producto_id, fisico in conteos_pendientes:
            db.add(ConteoDetalle(conteo_id=conteo.id, producto_id=producto_id, cantidad_fisica=fisico))

        # Un pedido pendiente para mostrar el flujo de pedidos.
        pedido = Pedido(proveedor_id=proveedores["Ferretería Central"].id, estado="pendiente")
        db.add(pedido)
        db.flush()
        tubo = productos['Tubo PVC 1/2" x 6 m']
        db.add(PedidoLinea(pedido_id=pedido.id, producto_id=tubo.id, cantidad=40, costo_unitario=18000))

        db.commit()
        print(f"Ejemplo cargado: {len(PRODUCTOS)} productos, conteo {periodo}.")
    finally:
        db.close()


if __name__ == "__main__":
    cargar_ejemplo()
