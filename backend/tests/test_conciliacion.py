"""Motor de cálculo y matriz de estados (especificación, sección 5).

    Stock Teórico   = Saldo inicial + Entradas facturadas - Salidas diarias (+ ajustes)
    Diferencia (Δ)  = Conteo físico - Stock Teórico
    Valor de Bodega = Conteo físico x Costo unitario
    CPP             = (Valor actual + Valor factura) / (Unid. actuales + Unid. factura)
"""

import pytest

from tests.helpers import contar, despachar, facturar, fila_inventario, periodo_actual


def test_stock_teorico_y_diferencia_cero_dan_ok(cliente, base):
    facturar(cliente, base, 50)
    despachar(cliente, base, 20)
    periodo = periodo_actual()
    contar(cliente, periodo, base["producto"]["id"], 30)

    fila = fila_inventario(cliente, periodo, base["producto"]["id"])
    assert fila["recibido"] == pytest.approx(50)
    assert fila["despachado"] == pytest.approx(20)
    assert fila["stock_teorico"] == pytest.approx(30)
    assert fila["diferencia"] == pytest.approx(0)
    assert fila["estado"] == "OK"


def test_conteo_menor_al_teorico_es_salida_y_no_alerta(cliente, base):
    facturar(cliente, base, 50)
    despachar(cliente, base, 20)
    periodo = periodo_actual()
    contar(cliente, periodo, base["producto"]["id"], 28)

    fila = fila_inventario(cliente, periodo, base["producto"]["id"])
    assert fila["diferencia"] == pytest.approx(-2)
    assert fila["estado"] == "SALIDA"


def test_conteo_mayor_al_teorico_es_sobrante(cliente, base):
    """Única alerta roja de la matriz de estados."""
    facturar(cliente, base, 50)
    despachar(cliente, base, 20)
    periodo = periodo_actual()
    contar(cliente, periodo, base["producto"]["id"], 33)

    fila = fila_inventario(cliente, periodo, base["producto"]["id"])
    assert fila["diferencia"] == pytest.approx(3)
    assert fila["estado"] == "SOBRANTE"


def test_los_negativos_mandan_sobre_los_demas_estados(cliente, base):
    """Con negativos > 0 la fila se marca NEGATIVO (SIN FACT.), sin importar la diferencia."""
    facturar(cliente, base, 10)
    despachar(cliente, base, 15, confirmar_negativo=True)
    periodo = periodo_actual()
    contar(cliente, periodo, base["producto"]["id"], 0)

    fila = fila_inventario(cliente, periodo, base["producto"]["id"])
    assert fila["cantidad_negativos"] == pytest.approx(5)
    assert fila["estado"] == "NEGATIVO"


def test_sin_conteo_la_fila_queda_pendiente(cliente, base):
    facturar(cliente, base, 50)
    fila = fila_inventario(cliente, periodo_actual(), base["producto"]["id"])
    assert fila["conteo_fisico"] is None
    assert fila["diferencia"] is None
    assert fila["estado"] == "PENDIENTE"


def test_el_valor_de_bodega_usa_el_conteo_fisico(cliente, base):
    facturar(cliente, base, 50)
    periodo = periodo_actual()
    contar(cliente, periodo, base["producto"]["id"], 48)

    fila = fila_inventario(cliente, periodo, base["producto"]["id"])
    assert fila["costo_unitario"] == pytest.approx(400000)
    assert fila["valor"] == pytest.approx(48 * 400000)

    inventario = cliente.get("/api/inventario", params={"mes": periodo}).json()
    assert inventario["totales"]["valor_bodega"] == pytest.approx(48 * 400000)


def test_el_ejemplo_de_costos_de_la_especificacion(cliente, base):
    """50 potes de pintura por $20.000.000 COP."""
    facturar(cliente, base, 50, costo=400000)
    periodo = periodo_actual()
    contar(cliente, periodo, base["producto"]["id"], 50)
    fila = fila_inventario(cliente, periodo, base["producto"]["id"])
    assert fila["valor"] == pytest.approx(20_000_000)


def test_costo_promedio_ponderado(cliente, base):
    """10 a $400.000 y 10 a $600.000 dan un promedio de $500.000."""
    facturar(cliente, base, 10, costo=400000, numero="FE-001")
    facturar(cliente, base, 10, costo=600000, numero="FE-002")
    periodo = periodo_actual()
    contar(cliente, periodo, base["producto"]["id"], 20)

    fila = fila_inventario(cliente, periodo, base["producto"]["id"])
    assert fila["costo_unitario"] == pytest.approx(500000)
    assert fila["valor"] == pytest.approx(20 * 500000)


def test_el_cruce_de_negativos_no_entra_en_el_promedio(cliente, base):
    """Solo el remanente que ingresa al stock pondera el costo."""
    facturar(cliente, base, 10, costo=400000, numero="FE-001")
    despachar(cliente, base, 20, confirmar_negativo=True)  # 10 en negativo, stock en 0
    facturar(cliente, base, 20, costo=600000, numero="FE-002")  # cruza 10, ingresan 10

    periodo = periodo_actual()
    contar(cliente, periodo, base["producto"]["id"], 10)
    fila = fila_inventario(cliente, periodo, base["producto"]["id"])
    # El stock quedó vacío antes de la factura, así que el nuevo costo manda.
    assert fila["costo_unitario"] == pytest.approx(600000)


def test_el_ajuste_entra_en_el_teorico(cliente, base):
    facturar(cliente, base, 50)
    respuesta = cliente.post(
        "/api/ajustes",
        json={"producto_id": base["producto"]["id"], "cantidad": -3, "motivo": "Material dañado en bodega"},
    )
    assert respuesta.status_code == 201
    periodo = periodo_actual()
    contar(cliente, periodo, base["producto"]["id"], 47)

    fila = fila_inventario(cliente, periodo, base["producto"]["id"])
    assert fila["ajuste"] == pytest.approx(-3)
    assert fila["stock_teorico"] == pytest.approx(47)
    assert fila["estado"] == "OK"


def test_el_historial_muestra_a_que_dependencia_salio_el_material(cliente, base):
    facturar(cliente, base, 50)
    despachar(cliente, base, 20, nota="Reparación de fachada")

    historial = cliente.get("/api/historial", params={"producto_id": base["producto"]["id"]}).json()
    tipos = [e["tipo"] for e in historial]
    assert "entrada" in tipos and "salida" in tipos
    salida = next(e for e in historial if e["tipo"] == "salida")
    assert salida["dependencia"] == "Obra Civil"
    assert salida["cantidad"] == pytest.approx(-20)
