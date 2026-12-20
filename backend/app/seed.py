"""Carga datos de ejemplo para probar la aplicación.

Uso (una sola vez, con la base migrada):
    docker compose run --rm api python -m app.seed

Si ya existen categorías en la base, no hace nada. Las entradas, salidas y conteos de ejemplo
se registran con los mismos servicios que usa la API, así que pasan todas las reglas.

Escenario de prueba del mes en curso:
- Cada dependencia tiene su propio catálogo (Aseo, Dirección Técnica, Mantenimiento Eléctrico).
- Tres productos quedan en NEGATIVO (salieron sin factura) y no tienen conteo: el mes no se puede
  cerrar hasta contarlos. El cable eléctrico alcanza el mínimo del proveedor para el Pedido Mayor.
- Válvula de paso: SOBRANTE (contada de más). Detergente industrial: SALIDA / FALTANTE.
"""

from datetime import date
from decimal import Decimal

from sqlalchemy import select

from app.database import SessionLocal
from app.models import Categoria, Conteo, ConteoDetalle, Cuadrilla, Dependencia, PrecioProveedor, Producto, Proveedor
from app.schemas import DespachoIn, FacturaIn, FacturaLineaIn
from app.services.operaciones import registrar_despacho, registrar_factura

DEPENDENCIAS = ["Aseo", "Dirección Técnica", "Mantenimiento Eléctrico"]

CUADRILLAS = [
    ("Cuadrilla de Aseo", "Aseo"),
    ("Cuadrilla Técnica", "Dirección Técnica"),
    ("Cuadrilla Eléctrica", "Mantenimiento Eléctrico"),
]

# nombre, contrato, NIT, monto mínimo de pedido (COP)
PROVEEDORES = [
    ("Aseo Profesional S.A.S.", "CTR-2026-001", "900111222-1", Decimal("1500000")),
    ("Ferretería Central", "CTR-2026-002", "900333444-2", Decimal("2000000")),
    ("Pinturas Andina", "CTR-2026-003", "900555666-3", Decimal("2000000")),
    ("Eléctricos del Valle", "CTR-2026-004", "900777888-4", Decimal("1000000")),
]

# nombre, categoría, dependencia, unidad, stock mínimo, despacho mensual, proveedor, costo unitario (COP),
# recibido en el mes, despachado en el mes, conteo físico (None = aún sin contar)
PRODUCTOS = [
    # Aseo
    ("Detergente industrial 5 L", "Limpieza", "Aseo", "garrafa", 5, 8, "Aseo Profesional S.A.S.", 65000, 20, 14, 4),
    ("Escoba industrial", "Herramientas", "Aseo", "unidad", 4, 5, "Aseo Profesional S.A.S.", 18000, 15, 10, 5),
    ("Bolsas de basura x 100", "Desechables", "Aseo", "paquete", 10, 12, "Aseo Profesional S.A.S.", 12000, 30, 35, None),
    # Dirección Técnica
    ('Tubo PVC 1/2" x 6 m', "Tuberías", "Dirección Técnica", "tubo", 20, 30, "Ferretería Central", 18000, 60, 45, 15),
    ('Válvula de paso 1/2"', "Válvulas", "Dirección Técnica", "unidad", 5, 8, "Ferretería Central", 35000, 12, 9, 5),
    ("Pote de pintura industrial", "Pintura", "Dirección Técnica", "pote", 5, 8, "Pinturas Andina", 400000, 12, 14, None),
    ("Cinta de demarcación", "Señalización", "Dirección Técnica", "rollo", 4, 4, "Ferretería Central", 9000, 10, 6, 4),
    # Mantenimiento Eléctrico
    ('Cable eléctrico 12 AWG (rollo 100 m)', "Cableado", "Mantenimiento Eléctrico", "rollo", 3, 4, "Eléctricos del Valle", 280000, 8, 15, None),
    ("Breaker 2x20 A", "Protección", "Mantenimiento Eléctrico", "unidad", 6, 6, "Eléctricos del Valle", 22000, 20, 12, 8),
    ("Cinta aislante", "Aislamiento", "Mantenimiento Eléctrico", "rollo", 10, 10, "Eléctricos del Valle", 4500, 25, 14, 11),
]


def cargar_ejemplo() -> None:
    db = SessionLocal()
    try:
        if db.scalar(select(Categoria.id).limit(1)) is not None:
            print("La base ya tiene datos; no se carga el ejemplo.")
            return

        hoy = date.today()
        primer_dia = hoy.replace(day=1)
        periodo = hoy.strftime("%Y-%m")

        dependencias = {n: Dependencia(nombre=n) for n in DEPENDENCIAS}
        db.add_all(dependencias.values())
        db.flush()
        db.add_all(Cuadrilla(nombre=n, dependencia_id=dependencias[d].id) for n, d in CUADRILLAS)

        categorias = {p[1]: Categoria(nombre=p[1]) for p in PRODUCTOS}
        db.add_all(categorias.values())

        proveedores = {
            n: Proveedor(nombre=n, contrato_ref=c, nit=nit, monto_minimo_pedido=minimo)
            for n, c, nit, minimo in PROVEEDORES
        }
        db.add_all(proveedores.values())
        db.flush()  # necesario para poder usar los id de categorías y proveedores

        productos = []
        for fila in PRODUCTOS:
            nombre, categoria, dependencia, unidad, minimo, mensual, proveedor, costo = fila[:8]
            producto = Producto(
                nombre=nombre,
                unidad=unidad,
                stock_minimo=Decimal(minimo),
                despacho_mensual=Decimal(mensual),
                dependencia_id=dependencias[dependencia].id,
                proveedor_id=proveedores[proveedor].id,
            )
            producto.categoria = categorias[categoria]
            db.add(producto)
            productos.append((producto, fila))
        db.flush()

        for producto, fila in productos:
            db.add(
                PrecioProveedor(
                    producto_id=producto.id,
                    proveedor_id=producto.proveedor_id,
                    costo_unitario=Decimal(fila[7]),
                )
            )
        db.commit()

        # Entradas del mes: una factura por proveedor, registrada con las reglas de la API.
        por_proveedor: dict[str, list[FacturaLineaIn]] = {}
        for producto, fila in productos:
            por_proveedor.setdefault(fila[6], []).append(
                FacturaLineaIn(
                    producto_id=producto.id,
                    dependencia_id=producto.dependencia_id,
                    cantidad=Decimal(fila[8]),
                    costo_unitario=Decimal(fila[7]),
                )
            )
        for numero, (proveedor, lineas) in enumerate(por_proveedor.items(), start=1):
            registrar_factura(
                db,
                FacturaIn(
                    numero_factura=f"FE-EJEMPLO-{numero:03d}",
                    proveedor_id=proveedores[proveedor].id,
                    fecha=primer_dia,
                    lineas=lineas,
                ),
            )

        # Salidas del mes. Lo que supera el stock facturado queda en negativo (confirmado a propósito).
        for producto, fila in productos:
            recibido, despachado = Decimal(fila[8]), Decimal(fila[9])
            registrar_despacho(
                db,
                DespachoIn(
                    dependencia_id=producto.dependencia_id,
                    producto_id=producto.id,
                    cantidad=Decimal(despachado),
                    fecha=primer_dia,
                    confirmar_negativo=despachado > recibido,
                    nota="Despacho de ejemplo",
                ),
            )

        # Conteo físico del mes, solo para los productos ya contados.
        conteo = Conteo(periodo=periodo)
        db.add(conteo)
        db.flush()
        for producto, fila in productos:
            if fila[10] is not None:
                db.add(ConteoDetalle(conteo_id=conteo.id, producto_id=producto.id, cantidad_fisica=Decimal(fila[10])))
        db.commit()

        print(f"Ejemplo cargado: {len(productos)} productos, {len(DEPENDENCIAS)} dependencias.")
    finally:
        db.close()


if __name__ == "__main__":
    cargar_ejemplo()
