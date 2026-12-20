from datetime import date


def crear(cliente, ruta, datos):
    respuesta = cliente.post(ruta, json=datos)
    assert respuesta.status_code in (200, 201), respuesta.text
    return respuesta.json()


def facturar(cliente, base, cantidad, costo=400000, numero="FE-001", fecha=None, **extra):
    """Registra una factura de una línea para el producto del escenario base."""
    datos = {
        "numero_factura": numero,
        "proveedor_id": base["proveedor"]["id"],
        "lineas": [
            {
                "producto_id": base["producto"]["id"],
                "dependencia_id": base["dependencia"]["id"],
                "cantidad": cantidad,
                "costo_unitario": costo,
            }
        ],
        **extra,
    }
    if fecha is not None:
        datos["fecha"] = fecha
    return cliente.post("/api/facturas", json=datos)


def despachar(cliente, base, cantidad, **extra):
    datos = {
        "dependencia_id": base["dependencia"]["id"],
        "producto_id": base["producto"]["id"],
        "cantidad": cantidad,
        **extra,
    }
    return cliente.post("/api/despachos", json=datos)


def producto_de(cliente, producto_id):
    for p in cliente.get("/api/productos").json():
        if p["id"] == producto_id:
            return p
    raise AssertionError(f"el producto {producto_id} no aparece en /api/productos")


def stock_de(cliente, producto_id):
    for fila in cliente.get("/api/stock").json():
        if fila["producto_id"] == producto_id:
            return fila
    raise AssertionError(f"el producto {producto_id} no aparece en /api/stock")


def contar(cliente, periodo, producto_id, cantidad):
    return cliente.put(f"/api/conteos/mensual/{periodo}/{producto_id}", json={"cantidad_fisica": cantidad})


def fila_inventario(cliente, periodo, producto_id):
    inventario = cliente.get("/api/inventario", params={"mes": periodo}).json()
    return next(f for f in inventario["filas"] if f["producto_id"] == producto_id)


def periodo_actual() -> str:
    return date.today().strftime("%Y-%m")
