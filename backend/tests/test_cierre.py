"""Paso 4: cierre mensual, historial inmutable e integridad transaccional."""

import pytest

from tests.helpers import contar, despachar, facturar, fila_inventario, periodo_actual


def test_no_se_cierra_un_mes_sin_conteo(cliente, base):
    facturar(cliente, base, 50)
    respuesta = cliente.post(f"/api/cierres/{periodo_actual()}")
    assert respuesta.status_code == 400
    assert "conteo físico" in respuesta.json()["detail"]


def test_no_se_cierra_con_productos_sin_contar(cliente, base):
    from tests.helpers import crear

    facturar(cliente, base, 50)
    crear(
        cliente,
        "/api/productos",
        {
            "nombre": "Brocha",
            "categoria_id": base["categoria"]["id"],
            "dependencia_id": base["dependencia"]["id"],
        },
    )
    periodo = periodo_actual()
    contar(cliente, periodo, base["producto"]["id"], 50)
    respuesta = cliente.post(f"/api/cierres/{periodo}")
    assert respuesta.status_code == 400
    assert "Brocha" in respuesta.json()["detail"]


def test_el_cierre_guarda_la_foto_del_periodo(cliente, base):
    facturar(cliente, base, 50)
    despachar(cliente, base, 20)
    periodo = periodo_actual()
    contar(cliente, periodo, base["producto"]["id"], 30)

    respuesta = cliente.post(f"/api/cierres/{periodo}")
    assert respuesta.status_code == 201
    assert respuesta.json()["valor_total_bodega"] == pytest.approx(30 * 400000)

    inventario = cliente.get("/api/inventario", params={"mes": periodo}).json()
    assert inventario["cerrado"] is True
    assert inventario["filas"][0]["stock_teorico"] == pytest.approx(30)
    assert inventario["totales"]["valor_bodega"] == pytest.approx(30 * 400000)


def test_un_mes_cerrado_no_se_cierra_dos_veces(cliente, base):
    facturar(cliente, base, 50)
    periodo = periodo_actual()
    contar(cliente, periodo, base["producto"]["id"], 50)
    assert cliente.post(f"/api/cierres/{periodo}").status_code == 201
    repetido = cliente.post(f"/api/cierres/{periodo}")
    assert repetido.status_code == 409


def test_un_mes_cerrado_no_admite_movimientos_ni_correcciones(cliente, base):
    facturar(cliente, base, 50)
    periodo = periodo_actual()
    contar(cliente, periodo, base["producto"]["id"], 50)
    cliente.post(f"/api/cierres/{periodo}")

    assert despachar(cliente, base, 1).status_code == 409
    assert facturar(cliente, base, 1, numero="FE-999").status_code == 409
    assert contar(cliente, periodo, base["producto"]["id"], 49).status_code == 409
    assert (
        cliente.post(
            "/api/ajustes",
            json={"producto_id": base["producto"]["id"], "cantidad": -1, "motivo": "tardío"},
        ).status_code
        == 409
    )


def test_la_foto_del_cierre_no_cambia_si_el_catalogo_cambia(cliente, base):
    facturar(cliente, base, 50)
    periodo = periodo_actual()
    contar(cliente, periodo, base["producto"]["id"], 50)
    cliente.post(f"/api/cierres/{periodo}")

    cliente.put(
        f"/api/productos/{base['producto']['id']}",
        json={
            "nombre": "Pote de pintura (renombrado)",
            "categoria_id": base["categoria"]["id"],
            "unidad": "pote",
            "dependencia_id": base["dependencia"]["id"],
            "proveedor_id": base["proveedor"]["id"],
        },
    )
    fila = fila_inventario(cliente, periodo, base["producto"]["id"])
    assert fila["nombre"] == "Pote de pintura"


def test_la_factura_repetida_se_rechaza_completa(cliente, base):
    assert facturar(cliente, base, 10, numero="FE-001").status_code == 201
    repetida = facturar(cliente, base, 10, numero="FE-001")
    assert repetida.status_code == 409
    from tests.helpers import producto_de

    assert producto_de(cliente, base["producto"]["id"])["stock_facturado"] == pytest.approx(10)


def test_una_linea_invalida_revierte_toda_la_factura(cliente, base):
    """Transacción atómica: si una línea falla, ninguna entra."""
    from tests.helpers import crear, producto_de

    ajeno = crear(
        cliente,
        "/api/productos",
        {
            "nombre": "Escoba",
            "categoria_id": base["categoria"]["id"],
            "dependencia_id": base["otra_dependencia"]["id"],
        },
    )
    respuesta = cliente.post(
        "/api/facturas",
        json={
            "numero_factura": "FE-MIXTA",
            "proveedor_id": base["proveedor"]["id"],
            "lineas": [
                {
                    "producto_id": base["producto"]["id"],
                    "dependencia_id": base["dependencia"]["id"],
                    "cantidad": 10,
                    "costo_unitario": 400000,
                },
                {
                    "producto_id": ajeno["id"],
                    "dependencia_id": base["dependencia"]["id"],  # dependencia equivocada
                    "cantidad": 5,
                    "costo_unitario": 1000,
                },
            ],
        },
    )
    assert respuesta.status_code == 400
    assert producto_de(cliente, base["producto"]["id"])["stock_facturado"] == pytest.approx(0)
    assert cliente.get("/api/facturas").json() == []


def test_el_ajuste_no_deja_el_stock_en_negativo(cliente, base):
    facturar(cliente, base, 10)
    respuesta = cliente.post(
        "/api/ajustes",
        json={"producto_id": base["producto"]["id"], "cantidad": -15, "motivo": "prueba"},
    )
    assert respuesta.status_code == 400
    from tests.helpers import producto_de

    assert producto_de(cliente, base["producto"]["id"])["stock_facturado"] == pytest.approx(10)
