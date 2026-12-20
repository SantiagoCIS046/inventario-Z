"""Paso 1: orden de pedido, bolsa de acumulación y verificación contra contrato."""

import pytest

from tests.helpers import crear, despachar, facturar


def pedir(cliente, base, cantidad):
    return cliente.post(
        "/api/pedidos",
        json={
            "proveedor_id": base["proveedor"]["id"],
            "lineas": [{"producto_id": base["producto"]["id"], "cantidad": cantidad}],
        },
    )


def test_pedido_bajo_el_minimo_queda_acumulando(cliente, base):
    """El proveedor no despacha hasta alcanzar su monto mínimo ($2.000.000)."""
    pedido = pedir(cliente, base, 3).json()  # 3 x $400.000 = $1.200.000
    assert pedido["estado"] == "ACUMULANDO"
    assert pedido["total"] == pytest.approx(1_200_000)
    assert pedido["numero_orden"].startswith("OP-")


def test_pedido_que_alcanza_el_minimo_queda_pendiente(cliente, base):
    pedido = pedir(cliente, base, 5).json()  # $2.000.000
    assert pedido["estado"] == "PENDIENTE"


def test_no_se_emite_un_pedido_bajo_el_minimo(cliente, base):
    pedido = pedir(cliente, base, 3).json()
    respuesta = cliente.post(f"/api/pedidos/{pedido['id']}/emitir")
    assert respuesta.status_code == 400
    assert "faltan" in respuesta.json()["detail"].lower()


def test_agregar_lineas_hasta_alcanzar_el_minimo_y_emitir(cliente, base):
    pedido = pedir(cliente, base, 3).json()
    ampliado = cliente.post(
        f"/api/pedidos/{pedido['id']}/lineas",
        json=[{"producto_id": base["producto"]["id"], "cantidad": 6}],
    ).json()
    assert ampliado["total"] == pytest.approx(2_400_000)
    emitido = cliente.post(f"/api/pedidos/{pedido['id']}/emitir")
    assert emitido.status_code == 200
    assert emitido.json()["estado"] == "PENDIENTE"


def test_ciclo_completo_de_estados(cliente, base):
    """ACUMULANDO -> PENDIENTE -> VERIFICADO_CONTRATO -> FACTURADO."""
    pedido = pedir(cliente, base, 5).json()
    assert pedido["estado"] == "PENDIENTE"

    verificado = cliente.post(f"/api/pedidos/{pedido['id']}/verificar-contrato")
    assert verificado.status_code == 200
    assert verificado.json()["estado"] == "VERIFICADO_CONTRATO"

    facturado = facturar(cliente, base, 5, numero="FE-100", pedido_id=pedido["id"])
    assert facturado.status_code == 201
    assert cliente.get(f"/api/pedidos/{pedido['id']}").json()["estado"] == "FACTURADO"


def test_no_se_factura_un_pedido_sin_verificar_contrato(cliente, base):
    pedido = pedir(cliente, base, 5).json()
    respuesta = facturar(cliente, base, 5, numero="FE-101", pedido_id=pedido["id"])
    assert respuesta.status_code == 400
    assert "verificado contra contrato" in respuesta.json()["detail"]


def test_verificacion_falla_si_el_precio_no_coincide_con_el_contrato(cliente, base):
    pedido = pedir(cliente, base, 5).json()
    cliente.put(
        "/api/precios",
        json={
            "producto_id": base["producto"]["id"],
            "proveedor_id": base["proveedor"]["id"],
            "costo_unitario": 450000,
        },
    )
    respuesta = cliente.post(f"/api/pedidos/{pedido['id']}/verificar-contrato")
    assert respuesta.status_code == 400
    assert "no coincide con el contrato" in respuesta.json()["detail"]


def test_producto_sin_precio_pactado_no_se_pide(cliente, base):
    otro = crear(
        cliente,
        "/api/productos",
        {
            "nombre": "Brocha",
            "categoria_id": base["categoria"]["id"],
            "dependencia_id": base["dependencia"]["id"],
        },
    )
    respuesta = cliente.post(
        "/api/pedidos",
        json={
            "proveedor_id": base["proveedor"]["id"],
            "lineas": [{"producto_id": otro["id"], "cantidad": 2}],
        },
    )
    assert respuesta.status_code == 400
    assert "precio pactado" in respuesta.json()["detail"]


def test_la_bolsa_agrupa_negativos_y_bajo_minimo_por_proveedor(cliente, base):
    facturar(cliente, base, 10)
    despachar(cliente, base, 14, confirmar_negativo=True)  # 4 en negativo, stock en 0

    bolsa = cliente.get("/api/acumulacion").json()
    proveedor = next(b for b in bolsa if b["proveedor_id"] == base["proveedor"]["id"])
    item = next(i for i in proveedor["items"] if i["producto_id"] == base["producto"]["id"])
    # 4 negativos + reposición (despacho mensual 20 + mínimo 10 - stock 0) = 34
    assert item["cantidad_sugerida"] == pytest.approx(34)
    assert proveedor["monto_acumulado"] == pytest.approx(34 * 400000)
    assert proveedor["alcanza_minimo"] is True
