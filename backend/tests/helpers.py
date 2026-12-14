def crear(cliente, ruta, datos):
    respuesta = cliente.post(ruta, json=datos)
    assert respuesta.status_code in (200, 201), respuesta.text
    return respuesta.json()


def contar(cliente, producto_id, fisico):
    """Registra un conteo de un solo producto y devuelve su fila del resumen."""
    datos = {"detalles": [{"producto_id": producto_id, "cantidad_fisica": fisico}]}
    return crear(cliente, "/api/conteos", datos)["resumen"][0]


def mover(cliente, producto_id, tipo, cantidad, **extra):
    datos = {"producto_id": producto_id, "tipo": tipo, "cantidad": cantidad, **extra}
    return cliente.post("/api/movimientos", json=datos)


def stock_de(cliente, producto_id):
    for fila in cliente.get("/api/stock").json():
        if fila["producto_id"] == producto_id:
            return fila["stock_teorico"]
    raise AssertionError(f"el producto {producto_id} no aparece en /api/stock")
