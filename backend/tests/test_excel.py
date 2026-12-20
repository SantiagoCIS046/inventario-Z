"""Exportación del cierre mensual a Excel (Fase 4 de la especificación).

Cada prueba abre el archivo que devuelve la API y comprueba lo que quedó escrito dentro.
"""

from io import BytesIO

import pytest
from openpyxl import load_workbook

from tests.helpers import contar, despachar, facturar, periodo_actual

TIPO_EXCEL = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def descargar(cliente, periodo):
    respuesta = cliente.get(f"/api/cierres/{periodo}/excel")
    assert respuesta.status_code == 200, respuesta.text
    return respuesta


def libro_de(cliente, periodo):
    return load_workbook(BytesIO(descargar(cliente, periodo).content))


def buscar_fila(hoja, texto, columna=3):
    """Devuelve la fila cuya celda de `columna` coincide con el texto."""
    for fila in hoja.iter_rows(min_row=1, max_col=16):
        if fila[columna - 1].value == texto:
            return fila
    raise AssertionError(f"no se encontró '{texto}' en la hoja {hoja.title}")


def test_la_descarga_es_un_excel_con_nombre_del_periodo(cliente, base):
    facturar(cliente, base, 50)
    periodo = periodo_actual()
    respuesta = descargar(cliente, periodo)
    assert respuesta.headers["content-type"] == TIPO_EXCEL
    assert f"conciliacion-{periodo}.xlsx" in respuesta.headers["content-disposition"]
    assert respuesta.content[:2] == b"PK"  # un .xlsx es un zip


def test_el_libro_trae_las_tres_hojas(cliente, base):
    facturar(cliente, base, 50)
    libro = libro_de(cliente, periodo_actual())
    assert libro.sheetnames == ["Conciliación", "Resumen", "Despachos por dependencia"]


def test_la_fila_del_producto_lleva_las_cifras_de_la_conciliacion(cliente, base):
    facturar(cliente, base, 50)
    despachar(cliente, base, 20)
    periodo = periodo_actual()
    contar(cliente, periodo, base["producto"]["id"], 30)

    hoja = libro_de(cliente, periodo)["Conciliación"]
    fila = buscar_fila(hoja, "Pote de pintura")
    assert fila[0].value == "Obra Civil"          # dependencia
    assert fila[5].value == 0                     # saldo inicial
    assert fila[6].value == 50                    # entradas facturadas
    assert fila[7].value == 20                    # salidas diarias
    assert fila[9].value == 30                    # stock teórico
    assert fila[11].value == 30                   # conteo físico
    assert fila[12].value == 0                    # diferencia
    assert fila[14] .value == pytest.approx(30 * 400000)  # valor de bodega
    assert fila[15].value == "OK"


def test_los_numeros_se_escriben_como_numeros_no_como_texto(cliente, base):
    """Si fueran texto, Excel no podría sumarlos ni totalizar la columna."""
    facturar(cliente, base, 50)
    periodo = periodo_actual()
    contar(cliente, periodo, base["producto"]["id"], 50)  # sin conteo, valor y diferencia van vacíos
    hoja = libro_de(cliente, periodo)["Conciliación"]
    fila = buscar_fila(hoja, "Pote de pintura")
    for indice in (5, 6, 7, 9, 10, 11, 12, 13, 14):
        assert isinstance(fila[indice].value, (int, float)), f"columna {indice + 1} no es numérica"


def test_el_sobrante_se_marca_con_su_texto_de_alerta(cliente, base):
    facturar(cliente, base, 50)
    periodo = periodo_actual()
    contar(cliente, periodo, base["producto"]["id"], 53)

    fila = buscar_fila(libro_de(cliente, periodo)["Conciliación"], "Pote de pintura")
    assert fila[12].value == 3
    assert fila[15].value == "SOBRANTE (ALERTA)"


def test_el_negativo_se_marca_con_su_texto(cliente, base):
    facturar(cliente, base, 10)
    despachar(cliente, base, 25, confirmar_negativo=True)
    periodo = periodo_actual()
    contar(cliente, periodo, base["producto"]["id"], 0)

    fila = buscar_fila(libro_de(cliente, periodo)["Conciliación"], "Pote de pintura")
    assert fila[10].value == 15                      # negativos
    assert fila[15].value == "NEGATIVO (SIN FACT.)"


def test_la_hoja_de_resumen_trae_los_totales(cliente, base):
    facturar(cliente, base, 50)
    despachar(cliente, base, 20)
    periodo = periodo_actual()
    contar(cliente, periodo, base["producto"]["id"], 30)

    hoja = libro_de(cliente, periodo)["Resumen"]
    valores = {fila[0].value: fila[1].value for fila in hoja.iter_rows(min_row=1, max_col=2)}
    assert valores["Valor de bodega (conteo × costo)"] == pytest.approx(30 * 400000)
    assert valores["Estado del periodo"] == "En curso"
    assert valores["Total entradas facturadas"] == 50
    assert valores["Total salidas diarias"] == 20


def test_la_hoja_de_despachos_agrupa_por_dependencia(cliente, base):
    facturar(cliente, base, 50)
    despachar(cliente, base, 12)
    despachar(cliente, base, 8)

    hoja = libro_de(cliente, periodo_actual())["Despachos por dependencia"]
    fila = buscar_fila(hoja, "Pote de pintura", columna=2)
    assert fila[0].value == "Obra Civil"
    assert fila[2].value == 20                               # unidades del mes
    assert fila[4].value == pytest.approx(20 * 400000)       # costo acumulado


def test_un_mes_cerrado_exporta_la_fotografia_guardada(cliente, base):
    facturar(cliente, base, 50)
    periodo = periodo_actual()
    contar(cliente, periodo, base["producto"]["id"], 50)
    assert cliente.post(f"/api/cierres/{periodo}").status_code == 201

    libro = libro_de(cliente, periodo)
    resumen = {f[0].value: f[1].value for f in libro["Resumen"].iter_rows(min_row=1, max_col=2)}
    assert resumen["Estado del periodo"] == "Cerrado"
    assert resumen["Fecha de cierre"] != "—"

    # El nombre del producto queda congelado aunque luego se renombre en el catálogo.
    cliente.put(
        f"/api/productos/{base['producto']['id']}",
        json={
            "nombre": "Pote de pintura (otro nombre)",
            "categoria_id": base["categoria"]["id"],
            "unidad": "pote",
            "dependencia_id": base["dependencia"]["id"],
            "proveedor_id": base["proveedor"]["id"],
        },
    )
    assert buscar_fila(libro_de(cliente, periodo)["Conciliación"], "Pote de pintura")


def test_un_mes_sin_datos_devuelve_un_libro_vacio_pero_valido(cliente, base):
    libro = libro_de(cliente, "2020-01")
    assert libro.sheetnames == ["Conciliación", "Resumen", "Despachos por dependencia"]
    hoja = libro["Despachos por dependencia"]
    textos = [c.value for fila in hoja.iter_rows(max_col=1) for c in fila]
    assert "No hubo despachos en el periodo." in textos


def test_un_periodo_mal_escrito_se_rechaza(cliente, base):
    respuesta = cliente.get("/api/cierres/2026-13/excel")
    assert respuesta.status_code == 400
