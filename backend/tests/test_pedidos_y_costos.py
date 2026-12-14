from datetime import datetime

import pytest

from tests.helpers import contar, crear, stock_de


def pedir(cliente, proveedor_id, lineas):
    return cliente.post("/api/pedidos", json={"proveedor_id": proveedor_id, "lineas": lineas})


def test_total_del_pedido_usa_el_precio_del_proveedor(cliente, base):
    respuesta = pedir(cliente, base["proveedor"]["id"], [{"producto_id": base["producto"]["id"], "cantidad": 50}])
    assert respuesta.status_code == 201
    assert respuesta.json()["total"] == pytest.approx(20_000_000)


def test_producto_sin_precio_con_el_proveedor_se_rechaza(cliente, base):
    otro = crear(
        cliente,
        "/api/productos",
        {"nombre": "Guantes", "categoria_id": base["categoria"]["id"], "unidad": "par"},
    )
    respuesta = pedir(cliente, base["proveedor"]["id"], [{"producto_id": otro["id"], "cantidad": 2}])
    assert respuesta.status_code == 400


def test_pedido_con_producto_repetido_se_rechaza(cliente, base):
    p = base["producto"]["id"]
    respuesta = pedir(cliente, base["proveedor"]["id"], [{"producto_id": p, "cantidad": 1}, {"producto_id": p, "cantidad": 2}])
    assert respuesta.status_code == 400


def test_recibir_pedido_suma_stock_y_no_se_puede_repetir(cliente, base):
    p = base["producto"]["id"]
    contar(cliente, p, 100)
    pedido = pedir(cliente, base["proveedor"]["id"], [{"producto_id": p, "cantidad": 50}]).json()

    recibido = cliente.post(f"/api/pedidos/{pedido['id']}/recibir")
    assert recibido.status_code == 200
    assert recibido.json()["estado"] == "recibido"
    assert stock_de(cliente, p) == pytest.approx(150)

    repetido = cliente.post(f"/api/pedidos/{pedido['id']}/recibir")
    assert repetido.status_code == 400
    assert stock_de(cliente, p) == pytest.approx(150)


def test_valorizacion_usa_el_costo_del_ultimo_pedido(cliente, base):
    p = base["producto"]["id"]
    contar(cliente, p, 100)
    pedir(cliente, base["proveedor"]["id"], [{"producto_id": p, "cantidad": 10}])

    nuevo_precio = cliente.put(
        "/api/precios",
        json={"producto_id": p, "proveedor_id": base["proveedor"]["id"], "costo_unitario": 500000},
    )
    assert nuevo_precio.status_code == 200
    pedir(cliente, base["proveedor"]["id"], [{"producto_id": p, "cantidad": 10}])

    periodo = datetime.now().strftime("%Y-%m")
    cliente.put(f"/api/conteos/mensual/{periodo}/{p}", json={"cantidad_fisica": 100})

    inventario = cliente.get("/api/inventario").json()
    fila = next(f for f in inventario["filas"] if f["producto_id"] == p)
    assert fila["costo_unitario"] == pytest.approx(500000)
    assert fila["conteo_fisico"] == pytest.approx(100)
    assert fila["valor"] == pytest.approx(100 * 500000)
    assert inventario["totales"]["valor"] == pytest.approx(50_000_000)


def test_producto_sin_pedidos_no_suma_al_valor(cliente, base):
    contar(cliente, base["producto"]["id"], 100)
    otro = crear(
        cliente,
        "/api/productos",
        {"nombre": "Guantes", "categoria_id": base["categoria"]["id"], "unidad": "par"},
    )
    contar(cliente, otro["id"], 10)

    inventario = cliente.get("/api/inventario").json()
    fila = next(f for f in inventario["filas"] if f["producto_id"] == otro["id"])
    assert fila["valor"] is None
    assert inventario["totales"]["valor"] == pytest.approx(0)
