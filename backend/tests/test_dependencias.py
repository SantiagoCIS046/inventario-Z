"""Aislamiento estricto por dependencia (especificación, sección 2 y regla de integridad 3).

Un insumo asignado a una dependencia no puede mezclarse ni despacharse a otra.
"""

import pytest

from tests.helpers import crear, despachar, facturar, producto_de


def test_despacho_a_otra_dependencia_se_rechaza(cliente, base):
    facturar(cliente, base, 50)
    respuesta = cliente.post(
        "/api/despachos",
        json={
            "dependencia_id": base["otra_dependencia"]["id"],
            "producto_id": base["producto"]["id"],
            "cantidad": 5,
        },
    )
    assert respuesta.status_code == 400
    assert "otra dependencia" in respuesta.json()["detail"]
    assert producto_de(cliente, base["producto"]["id"])["stock_facturado"] == pytest.approx(50)


def test_factura_a_otra_dependencia_se_rechaza(cliente, base):
    respuesta = cliente.post(
        "/api/facturas",
        json={
            "numero_factura": "FE-X",
            "proveedor_id": base["proveedor"]["id"],
            "lineas": [
                {
                    "producto_id": base["producto"]["id"],
                    "dependencia_id": base["otra_dependencia"]["id"],
                    "cantidad": 10,
                    "costo_unitario": 400000,
                }
            ],
        },
    )
    assert respuesta.status_code == 400
    assert "otra dependencia" in respuesta.json()["detail"]
    assert producto_de(cliente, base["producto"]["id"])["stock_facturado"] == pytest.approx(0)


def test_el_catalogo_se_filtra_por_dependencia(cliente, base):
    crear(
        cliente,
        "/api/productos",
        {
            "nombre": "Escoba",
            "categoria_id": base["categoria"]["id"],
            "dependencia_id": base["otra_dependencia"]["id"],
        },
    )
    propios = cliente.get("/api/productos", params={"dependencia_id": base["dependencia"]["id"]}).json()
    assert [p["nombre"] for p in propios] == ["Pote de pintura"]
    ajenos = cliente.get("/api/productos", params={"dependencia_id": base["otra_dependencia"]["id"]}).json()
    assert [p["nombre"] for p in ajenos] == ["Escoba"]


def test_cuadrilla_de_otra_dependencia_se_rechaza(cliente, base):
    facturar(cliente, base, 50)
    ajena = crear(
        cliente,
        "/api/cuadrillas",
        {"nombre": "Cuadrilla de aseo", "dependencia_id": base["otra_dependencia"]["id"]},
    )
    respuesta = despachar(cliente, base, 5, cuadrilla_id=ajena["id"])
    assert respuesta.status_code == 400
    assert "no pertenece" in respuesta.json()["detail"]


def test_producto_sin_dependencia_no_se_crea(cliente, base):
    respuesta = cliente.post(
        "/api/productos",
        json={"nombre": "Sin dueño", "categoria_id": base["categoria"]["id"]},
    )
    assert respuesta.status_code == 422


def test_no_se_cambia_la_dependencia_con_stock_pendiente(cliente, base):
    facturar(cliente, base, 10)
    producto = base["producto"]
    respuesta = cliente.put(
        f"/api/productos/{producto['id']}",
        json={
            "nombre": producto["nombre"],
            "categoria_id": base["categoria"]["id"],
            "unidad": producto["unidad"],
            "dependencia_id": base["otra_dependencia"]["id"],
            "proveedor_id": base["proveedor"]["id"],
        },
    )
    assert respuesta.status_code == 409
    assert producto_de(cliente, producto["id"])["dependencia_id"] == base["dependencia"]["id"]


def test_el_acumulado_de_la_dependencia_suma_unidades_y_costo(cliente, base):
    facturar(cliente, base, 50)
    despachar(cliente, base, 12)
    despachar(cliente, base, 8)
    acumulado = cliente.get(f"/api/dependencias/{base['dependencia']['id']}/acumulado").json()
    fila = next(p for p in acumulado["productos"] if p["producto_id"] == base["producto"]["id"])
    assert fila["cantidad"] == pytest.approx(20)
    assert acumulado["costo_total"] == pytest.approx(20 * 400000)
