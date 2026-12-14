import pytest

from tests.helpers import contar, mover, stock_de


def test_entrada_y_salida_actualizan_el_stock(cliente, base):
    p = base["producto"]["id"]
    contar(cliente, p, 100)
    assert mover(cliente, p, "entrada", 50).status_code == 201
    assert mover(cliente, p, "salida", 30, cuadrilla_id=base["cuadrilla"]["id"]).status_code == 201
    assert stock_de(cliente, p) == pytest.approx(120)


def test_ajuste_negativo_reduce_el_stock(cliente, base):
    p = base["producto"]["id"]
    contar(cliente, p, 100)
    assert mover(cliente, p, "ajuste", -5).status_code == 201
    assert stock_de(cliente, p) == pytest.approx(95)


def test_salida_mayor_al_stock_se_rechaza(cliente, base):
    p = base["producto"]["id"]
    contar(cliente, p, 10)
    respuesta = mover(cliente, p, "salida", 11)
    assert respuesta.status_code == 400
    assert "Stock insuficiente" in respuesta.json()["detail"]
    assert stock_de(cliente, p) == pytest.approx(10)


def test_conteo_compara_teorico_y_calcula_consumo(cliente, base):
    p = base["producto"]["id"]
    contar(cliente, p, 100)
    mover(cliente, p, "salida", 30)
    fila = contar(cliente, p, 60)
    assert fila["stock_teorico"] == pytest.approx(70)
    assert fila["diferencia"] == pytest.approx(-10)
    assert fila["consumo_periodo"] == pytest.approx(30)
    assert fila["sin_conteo_previo"] is False


def test_primer_conteo_se_marca_como_inicial(cliente, base):
    fila = contar(cliente, base["producto"]["id"], 100)
    assert fila["sin_conteo_previo"] is True


def test_el_ultimo_conteo_reinicia_la_base_del_stock(cliente, base):
    p = base["producto"]["id"]
    contar(cliente, p, 100)
    mover(cliente, p, "salida", 30)
    contar(cliente, p, 60)
    assert stock_de(cliente, p) == pytest.approx(60)
    mover(cliente, p, "entrada", 5)
    assert stock_de(cliente, p) == pytest.approx(65)


def test_entrada_con_cantidad_cero_se_rechaza(cliente, base):
    respuesta = mover(cliente, base["producto"]["id"], "entrada", 0)
    assert respuesta.status_code == 400


def test_conteo_con_producto_repetido_se_rechaza(cliente, base):
    p = base["producto"]["id"]
    datos = {"detalles": [{"producto_id": p, "cantidad_fisica": 1}, {"producto_id": p, "cantidad_fisica": 2}]}
    assert cliente.post("/api/conteos", json=datos).status_code == 400
