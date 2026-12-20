"""Exportación del cierre mensual a Excel (Fase 4 de la especificación).

Genera un libro con tres hojas:
  - Conciliación: la tabla del mes, fila por producto, con el mismo semáforo de la pantalla.
  - Resumen: valor de bodega, material sin facturar y conteo de estados.
  - Despachos por dependencia: el consumo del mes, que es el acumulado de cada área.

Sirve tanto para un mes cerrado (usa la fotografía guardada) como para uno en curso.
"""

from datetime import date, datetime
from decimal import Decimal
from io import BytesIO

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import CierreMensual, DespachoDiario, Dependencia, Producto
from app.services.stock import (
    ESTADOS_FILA,
    filas_cierre,
    filas_periodo,
    limites_periodo,
    resumen_filas,
)

MONEDA = '"$"#,##0'
CANTIDAD = "#,##0.###"

AZUL = "1F4E79"
BLANCO = "FFFFFF"
GRIS_SUAVE = "F2F2F2"

# Relleno de cada estado, igual que el semáforo de la interfaz.
RELLENO_ESTADO = {
    "NEGATIVO": PatternFill("solid", fgColor="FFF3CD"),
    "OK": PatternFill("solid", fgColor="E8F5E9"),
    "SALIDA": PatternFill("solid", fgColor="EDEFF2"),
    "SOBRANTE": PatternFill("solid", fgColor="FBD5D5"),
    "PENDIENTE": PatternFill("solid", fgColor="FFFFFF"),
}
COLOR_TEXTO_ESTADO = {
    "NEGATIVO": "8A6100",
    "OK": "1E6B34",
    "SALIDA": "44505F",
    "SOBRANTE": "A32020",
    "PENDIENTE": "8A8A8A",
}
TEXTO_ESTADO = {"NEGATIVO": "NEGATIVO (SIN FACT.)", "SOBRANTE": "SOBRANTE (ALERTA)"}

_LINEA = Side(style="thin", color="D0D0D0")
BORDE = Border(left=_LINEA, right=_LINEA, top=_LINEA, bottom=_LINEA)

# (encabezado, clave de la fila, formato de número)
COLUMNAS = [
    ("Dependencia", "dependencia", None),
    ("Categoría", "categoria", None),
    ("Producto", "nombre", None),
    ("Proveedor", "proveedor", None),
    ("Unidad", "unidad", None),
    ("Saldo inicial", "saldo_inicial", CANTIDAD),
    ("Entradas facturadas", "recibido", CANTIDAD),
    ("Salidas diarias", "despachado", CANTIDAD),
    ("Ajustes", "ajuste", CANTIDAD),
    ("Stock teórico", "stock_teorico", CANTIDAD),
    ("Negativos (sin fact.)", "cantidad_negativos", CANTIDAD),
    ("Conteo físico", "conteo_fisico", CANTIDAD),
    ("Diferencia", "diferencia", CANTIDAD),
    ("Costo unitario", "costo_unitario", MONEDA),
    ("Valor bodega", "valor", MONEDA),
    ("Estado", "estado", None),
]


def _numero(valor):
    """Excel guarda números, no texto: los Decimal se pasan a float."""
    return float(valor) if isinstance(valor, Decimal) else valor


def _titulo(hoja, texto: str, ancho: int, fila: int = 1) -> int:
    celda = hoja.cell(row=fila, column=1, value=texto)
    celda.font = Font(bold=True, size=13, color=AZUL)
    hoja.merge_cells(start_row=fila, start_column=1, end_row=fila, end_column=ancho)
    return fila + 1


def _encabezado_tabla(hoja, fila: int, encabezados: list[str]) -> int:
    for columna, texto in enumerate(encabezados, start=1):
        celda = hoja.cell(row=fila, column=columna, value=texto)
        celda.font = Font(bold=True, color=BLANCO, size=10)
        celda.fill = PatternFill("solid", fgColor=AZUL)
        celda.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        celda.border = BORDE
    hoja.row_dimensions[fila].height = 30
    return fila + 1


def _ajustar_anchos(hoja, anchos: list[int]) -> None:
    for i, ancho in enumerate(anchos, start=1):
        hoja.column_dimensions[get_column_letter(i)].width = ancho


def _hoja_conciliacion(libro: Workbook, periodo: str, filas: list[dict], cerrado: bool,
                       fecha_cierre: datetime | None) -> None:
    hoja = libro.active
    hoja.title = "Conciliación"

    siguiente = _titulo(hoja, f"Conciliación mensual de bodega · {periodo}", len(COLUMNAS))
    estado_doc = (
        f"Cierre oficial del {fecha_cierre:%d/%m/%Y %H:%M}" if cerrado and fecha_cierre
        else "Mes en curso (sin cerrar): los valores aún pueden cambiar"
    )
    nota = hoja.cell(row=siguiente, column=1, value=estado_doc)
    nota.font = Font(italic=True, size=9, color="606060")
    hoja.merge_cells(start_row=siguiente, start_column=1, end_row=siguiente, end_column=len(COLUMNAS))

    primera = _encabezado_tabla(hoja, siguiente + 2, [c[0] for c in COLUMNAS])

    for indice, datos in enumerate(filas):
        fila = primera + indice
        for columna, (_, clave, formato) in enumerate(COLUMNAS, start=1):
            valor = datos[clave]
            if clave == "estado":
                valor = TEXTO_ESTADO.get(valor, valor)
            celda = hoja.cell(row=fila, column=columna, value=_numero(valor))
            celda.border = BORDE
            if formato:
                celda.number_format = formato
            if indice % 2:
                celda.fill = PatternFill("solid", fgColor=GRIS_SUAVE)

        estado = datos["estado"]
        celda_estado = hoja.cell(row=fila, column=len(COLUMNAS))
        celda_estado.fill = RELLENO_ESTADO[estado]
        celda_estado.font = Font(bold=estado in ("SOBRANTE", "NEGATIVO"), color=COLOR_TEXTO_ESTADO[estado], size=10)
        celda_estado.alignment = Alignment(horizontal="center")
        # La diferencia se resalta solo cuando es sobrante, única alerta de la especificación.
        if estado == "SOBRANTE":
            diferencia = hoja.cell(row=fila, column=13)
            diferencia.font = Font(bold=True, color=COLOR_TEXTO_ESTADO["SOBRANTE"])

    ultima = primera + len(filas) - 1
    if filas:
        total = hoja.cell(row=ultima + 1, column=1, value="TOTAL")
        total.font = Font(bold=True)
        for columna in (6, 7, 8, 9, 10, 11, 12, 15):
            letra = get_column_letter(columna)
            celda = hoja.cell(row=ultima + 1, column=columna, value=f"=SUM({letra}{primera}:{letra}{ultima})")
            celda.font = Font(bold=True)
            celda.number_format = MONEDA if columna == 15 else CANTIDAD
            celda.border = Border(top=Side(style="medium", color=AZUL))
        hoja.auto_filter.ref = f"A{primera - 1}:{get_column_letter(len(COLUMNAS))}{ultima}"

    hoja.freeze_panes = hoja.cell(row=primera, column=4)
    _ajustar_anchos(hoja, [18, 16, 34, 22, 10, 12, 14, 13, 10, 13, 15, 13, 11, 14, 16, 20])


def _hoja_resumen(libro: Workbook, periodo: str, totales: dict, filas: list[dict],
                  cerrado: bool, fecha_cierre: datetime | None) -> None:
    hoja = libro.create_sheet("Resumen")
    fila = _titulo(hoja, f"Resumen del periodo {periodo}", 3)
    fila += 1

    generales = [
        ("Estado del periodo", "Cerrado" if cerrado else "En curso", None),
        ("Fecha de cierre", fecha_cierre.strftime("%d/%m/%Y %H:%M") if fecha_cierre else "—", None),
        ("Productos en el catálogo", len(filas), CANTIDAD),
        ("Valor de bodega (conteo × costo)", totales["valor_bodega"], MONEDA),
        ("Unidades en negativo (sin facturar)", totales["total_negativos"], CANTIDAD),
        ("Valor del material sin facturar", totales["valor_negativos"], MONEDA),
        ("Total entradas facturadas", totales["recibido"], CANTIDAD),
        ("Total salidas diarias", totales["despachado"], CANTIDAD),
    ]
    for etiqueta, valor, formato in generales:
        hoja.cell(row=fila, column=1, value=etiqueta).font = Font(bold=True, size=10)
        celda = hoja.cell(row=fila, column=2, value=_numero(valor))
        if formato:
            celda.number_format = formato
        fila += 1

    fila += 1
    hoja.cell(row=fila, column=1, value="Semáforo de conciliación").font = Font(bold=True, size=11, color=AZUL)
    fila = _encabezado_tabla(hoja, fila + 1, ["Estado", "Productos", "Significado"])

    significados = {
        "NEGATIVO": "Material físico sin factura del proveedor; se acumula para el pedido mayor",
        "OK": "Conteo físico igual al stock teórico",
        "SALIDA": "Conteo menor al teórico: salida o consumo no registrado",
        "SOBRANTE": "Conteo mayor al teórico: revisar facturas, conteo o material sin facturar",
        "PENDIENTE": "Sin conteo físico registrado en el mes",
    }
    for estado in ESTADOS_FILA:
        etiqueta = hoja.cell(row=fila, column=1, value=TEXTO_ESTADO.get(estado, estado))
        etiqueta.fill = RELLENO_ESTADO[estado]
        etiqueta.font = Font(bold=estado in ("SOBRANTE", "NEGATIVO"), color=COLOR_TEXTO_ESTADO[estado], size=10)
        etiqueta.border = BORDE
        cantidad = hoja.cell(row=fila, column=2, value=totales["estados"][estado])
        cantidad.alignment = Alignment(horizontal="center")
        cantidad.border = BORDE
        hoja.cell(row=fila, column=3, value=significados[estado]).border = BORDE
        fila += 1

    _ajustar_anchos(hoja, [36, 22, 74])


def _hoja_despachos(libro: Workbook, db: Session, inicio: date, fin: date) -> None:
    """Consumo del mes por dependencia: unidades y costo acumulado."""
    hoja = libro.create_sheet("Despachos por dependencia")
    fila = _titulo(hoja, "Consumo del mes por dependencia", 5)
    fila = _encabezado_tabla(
        hoja, fila + 1,
        ["Dependencia", "Producto", "Unidades", "De ellas sin facturar", "Costo acumulado"],
    )

    consultadas = db.execute(
        select(
            Dependencia.nombre,
            Producto.nombre,
            func.sum(DespachoDiario.cantidad),
            func.sum(DespachoDiario.cantidad_negativa),
            func.sum(DespachoDiario.costo_total),
        )
        .join(Dependencia, Dependencia.id == DespachoDiario.dependencia_id)
        .join(Producto, Producto.id == DespachoDiario.producto_id)
        .where(DespachoDiario.fecha >= inicio, DespachoDiario.fecha < fin)
        .group_by(Dependencia.nombre, Producto.nombre)
        .order_by(Dependencia.nombre, Producto.nombre)
    ).all()

    primera = fila
    for indice, (dependencia, producto, cantidad, negativa, costo) in enumerate(consultadas):
        valores = [dependencia, producto, _numero(cantidad), _numero(negativa), _numero(costo)]
        for columna, valor in enumerate(valores, start=1):
            celda = hoja.cell(row=fila, column=columna, value=valor)
            celda.border = BORDE
            if columna in (3, 4):
                celda.number_format = CANTIDAD
            elif columna == 5:
                celda.number_format = MONEDA
            if indice % 2:
                celda.fill = PatternFill("solid", fgColor=GRIS_SUAVE)
        fila += 1

    if consultadas:
        hoja.cell(row=fila, column=1, value="TOTAL").font = Font(bold=True)
        for columna in (3, 4, 5):
            letra = get_column_letter(columna)
            celda = hoja.cell(row=fila, column=columna, value=f"=SUM({letra}{primera}:{letra}{fila - 1})")
            celda.font = Font(bold=True)
            celda.number_format = MONEDA if columna == 5 else CANTIDAD
            celda.border = Border(top=Side(style="medium", color=AZUL))
        hoja.auto_filter.ref = f"A{primera - 1}:E{fila - 1}"
    else:
        hoja.cell(row=fila, column=1, value="No hubo despachos en el periodo.").font = Font(italic=True, color="808080")

    hoja.freeze_panes = hoja.cell(row=primera, column=1)
    _ajustar_anchos(hoja, [26, 38, 14, 22, 20])


def libro_del_periodo(db: Session, periodo: str) -> bytes:
    """Arma el archivo .xlsx del periodo y devuelve sus bytes."""
    inicio, fin = limites_periodo(periodo)
    cierre = db.scalar(select(CierreMensual).where(CierreMensual.mes_periodo == periodo))
    if cierre is not None:
        filas, cerrado, fecha_cierre = filas_cierre(cierre.detalles), True, cierre.fecha_cierre
    else:
        filas, cerrado, fecha_cierre = filas_periodo(db, periodo), False, None
    filas.sort(key=lambda f: (f["dependencia"], f["nombre"]))

    libro = Workbook()
    libro.properties.title = f"Conciliación de inventario {periodo}"
    _hoja_conciliacion(libro, periodo, filas, cerrado, fecha_cierre)
    _hoja_resumen(libro, periodo, resumen_filas(filas), filas, cerrado, fecha_cierre)
    _hoja_despachos(libro, db, inicio, fin)

    memoria = BytesIO()
    libro.save(memoria)
    return memoria.getvalue()
