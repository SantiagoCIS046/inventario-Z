"""Ciclo de vida de los negativos (especificación, sección 4).

Un negativo es material físico en bodega que el proveedor aún no ha facturado.
Las tres fases: origen en el despacho, acumulación por proveedor y cruce al facturar.
"""

import pytest

from tests.helpers import despachar, facturar, producto_de, stock_de


def test_despacho_sobre_el_stock_se_rechaza_sin_confirmar_negativo(cliente, base):
    facturar(cliente, base, 10)
    respuesta = despachar(cliente, base, 15)
    assert respuesta.status_code == 400
    assert "insuficiente" in respuesta.json()["detail"]
    # Nada cambió: la operación completa se revirtió.
    producto = producto_de(cliente, base["producto"]["id"])
    assert producto["stock_facturado"] == pytest.approx(10)
    assert producto["cantidad_negativos"] == pytest.approx(0)


def test_despacho_confirmado_deja_el_faltante_en_negativos(cliente, base):
    """Fase 1: origen en el despacho. El stock facturado llega a 0, nunca a un valor negativo."""
    facturar(cliente, base, 10)
    respuesta = despachar(cliente, base, 15, confirmar_negativo=True)
    assert respuesta.status_code == 201
    cuerpo = respuesta.json()
    assert cuerpo["cantidad_negativa"] == pytest.approx(5)
    assert cuerpo["es_negativo"] is True

    producto = producto_de(cliente, base["producto"]["id"])
    assert producto["stock_facturado"] == pytest.approx(0)
    assert producto["cantidad_negativos"] == pytest.approx(5)


def test_el_stock_teorico_descuenta_los_negativos(cliente, base):
    facturar(cliente, base, 10)
    despachar(cliente, base, 15, confirmar_negativo=True)
    fila = stock_de(cliente, base["producto"]["id"])
    assert fila["stock_facturado"] == pytest.approx(0)
    assert fila["cantidad_negativos"] == pytest.approx(5)
    assert fila["stock_teorico"] == pytest.approx(-5)


def test_cruce_automatico_del_ejemplo_de_la_especificacion(cliente, base):
    """Fase 3: 15 unidades en negativo + factura por 50 = negativos en 0 y 35 al stock."""
    facturar(cliente, base, 10, numero="FE-001")
    despachar(cliente, base, 25, confirmar_negativo=True)
    producto = producto_de(cliente, base["producto"]["id"])
    assert producto["cantidad_negativos"] == pytest.approx(15)
    assert producto["stock_facturado"] == pytest.approx(0)

    respuesta = facturar(cliente, base, 50, numero="FE-002")
    assert respuesta.status_code == 201
    linea = respuesta.json()["lineas"][0]
    assert linea["negativos_cruzados"] == pytest.approx(15)
    assert linea["ingresa_a_stock"] == pytest.approx(35)
    assert linea["cantidad_negativos"] == pytest.approx(0)
    assert linea["stock_facturado"] == pytest.approx(35)


def test_factura_menor_a_la_deuda_liquida_solo_una_parte(cliente, base):
    facturar(cliente, base, 10, numero="FE-001")
    despachar(cliente, base, 30, confirmar_negativo=True)  # 20 en negativo
    respuesta = facturar(cliente, base, 8, numero="FE-002")
    linea = respuesta.json()["lineas"][0]
    assert linea["negativos_cruzados"] == pytest.approx(8)
    assert linea["ingresa_a_stock"] == pytest.approx(0)
    assert linea["cantidad_negativos"] == pytest.approx(12)
    assert linea["stock_facturado"] == pytest.approx(0)


def test_los_negativos_van_a_la_bolsa_de_acumulacion(cliente, base):
    """Fase 2: acumulación por proveedor, valorizada, frente al monto mínimo."""
    facturar(cliente, base, 10)
    despachar(cliente, base, 15, confirmar_negativo=True)  # 5 en negativo a $400.000

    bolsa = cliente.get("/api/acumulacion").json()
    proveedor = next(b for b in bolsa if b["proveedor_id"] == base["proveedor"]["id"])
    item = next(i for i in proveedor["items"] if i["producto_id"] == base["producto"]["id"])
    assert item["cantidad_negativos"] == pytest.approx(5)
    assert proveedor["monto_minimo"] == pytest.approx(2_000_000)
    # 5 negativos + reposición hasta el mínimo, todo valorizado al precio pactado.
    assert proveedor["monto_acumulado"] > 0
    assert proveedor["faltante"] == pytest.approx(
        max(2_000_000 - float(proveedor["monto_acumulado"]), 0)
    )


def test_el_despacho_sin_negativo_no_toca_el_contador(cliente, base):
    facturar(cliente, base, 50)
    despachar(cliente, base, 20)
    producto = producto_de(cliente, base["producto"]["id"])
    assert producto["stock_facturado"] == pytest.approx(30)
    assert producto["cantidad_negativos"] == pytest.approx(0)
