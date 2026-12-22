// Exportación del cierre mensual a Excel.
//
// Genera un libro con tres hojas:
//   - Conciliación: la tabla del mes, fila por producto, con el mismo semáforo de la pantalla.
//   - Resumen: valor de bodega, material sin facturar y conteo de estados.
//   - Despachos por dependencia: el consumo del mes, que es el acumulado de cada área.
//
// Sirve tanto para un mes cerrado (usa la fotografía guardada) como para uno en curso.
import ExcelJS from "exceljs";
import { filas, una } from "../db/pool.js";
import { ESTADOS_FILA, filasCierre, filasPeriodo, resumenFilas } from "./stock.js";
import { limitesPeriodo } from "./periodos.js";

/** Orden por código de carácter (como ordenaba Python). */
const comparar = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

const MONEDA = '"$"#,##0';
const CANTIDAD = "#,##0.###";
const AZUL = "FF1F4E79";
const GRIS_SUAVE = "FFF2F2F2";

const relleno = (argb) => ({ type: "pattern", pattern: "solid", fgColor: { argb } });

// Relleno de cada estado, igual que el semáforo de la interfaz.
const RELLENO_ESTADO = {
  NEGATIVO: relleno("FFFFF3CD"),
  OK: relleno("FFE8F5E9"),
  SALIDA: relleno("FFEDEFF2"),
  SOBRANTE: relleno("FFFBD5D5"),
  PENDIENTE: relleno("FFFFFFFF"),
};
const COLOR_TEXTO_ESTADO = {
  NEGATIVO: "FF8A6100",
  OK: "FF1E6B34",
  SALIDA: "FF44505F",
  SOBRANTE: "FFA32020",
  PENDIENTE: "FF8A8A8A",
};
const TEXTO_ESTADO = { NEGATIVO: "NEGATIVO (SIN FACT.)", SOBRANTE: "SOBRANTE (ALERTA)" };

const LINEA = { style: "thin", color: { argb: "FFD0D0D0" } };
const BORDE = { top: LINEA, left: LINEA, bottom: LINEA, right: LINEA };

// [encabezado, clave de la fila, formato de número]
const COLUMNAS = [
  ["Dependencia", "dependencia", null],
  ["Categoría", "categoria", null],
  ["Producto", "nombre", null],
  ["Proveedor", "proveedor", null],
  ["Unidad", "unidad", null],
  ["Saldo inicial", "saldo_inicial", CANTIDAD],
  ["Entradas facturadas", "recibido", CANTIDAD],
  ["Salidas diarias", "despachado", CANTIDAD],
  ["Ajustes", "ajuste", CANTIDAD],
  ["Stock teórico", "stock_teorico", CANTIDAD],
  ["Negativos (sin fact.)", "cantidad_negativos", CANTIDAD],
  ["Conteo físico", "conteo_fisico", CANTIDAD],
  ["Diferencia", "diferencia", CANTIDAD],
  ["Costo unitario", "costo_unitario", MONEDA],
  ["Valor bodega", "valor", MONEDA],
  ["Estado", "estado", null],
];

/** Fecha y hora "dd/mm/aaaa hh:mm" a partir del texto ISO que devuelve la base. */
function formatearFechaHora(iso) {
  const [dia, hora = "00:00"] = String(iso).split(/[T ]/);
  const [anio, mes, d] = dia.split("-");
  return `${d}/${mes}/${anio} ${hora.slice(0, 5)}`;
}

function titulo(hoja, texto, ancho, fila = 1) {
  const celda = hoja.getCell(fila, 1);
  celda.value = texto;
  celda.font = { bold: true, size: 13, color: { argb: AZUL } };
  hoja.mergeCells(fila, 1, fila, ancho);
  return fila + 1;
}

function encabezadoTabla(hoja, fila, encabezados) {
  encabezados.forEach((texto, i) => {
    const celda = hoja.getCell(fila, i + 1);
    celda.value = texto;
    celda.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
    celda.fill = relleno(AZUL);
    celda.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    celda.border = BORDE;
  });
  hoja.getRow(fila).height = 30;
  return fila + 1;
}

function ajustarAnchos(hoja, anchos) {
  anchos.forEach((ancho, i) => {
    hoja.getColumn(i + 1).width = ancho;
  });
}

function hojaConciliacion(libro, periodo, lista, cerrado, fechaCierre) {
  const hoja = libro.addWorksheet("Conciliación");
  const siguiente = titulo(hoja, `Conciliación mensual de bodega · ${periodo}`, COLUMNAS.length);
  const estadoDoc =
    cerrado && fechaCierre
      ? `Cierre oficial del ${formatearFechaHora(fechaCierre)}`
      : "Mes en curso (sin cerrar): los valores aún pueden cambiar";
  const nota = hoja.getCell(siguiente, 1);
  nota.value = estadoDoc;
  nota.font = { italic: true, size: 9, color: { argb: "FF606060" } };
  hoja.mergeCells(siguiente, 1, siguiente, COLUMNAS.length);

  const primera = encabezadoTabla(hoja, siguiente + 2, COLUMNAS.map((c) => c[0]));

  lista.forEach((datos, indice) => {
    const fila = primera + indice;
    COLUMNAS.forEach(([, clave, formato], i) => {
      let valor = datos[clave];
      if (clave === "estado") valor = TEXTO_ESTADO[valor] ?? valor;
      const celda = hoja.getCell(fila, i + 1);
      celda.value = valor ?? null;
      celda.border = BORDE;
      if (formato) celda.numFmt = formato;
      if (indice % 2) celda.fill = relleno(GRIS_SUAVE);
    });

    const estado = datos.estado;
    const celdaEstado = hoja.getCell(fila, COLUMNAS.length);
    celdaEstado.fill = RELLENO_ESTADO[estado];
    celdaEstado.font = {
      bold: estado === "SOBRANTE" || estado === "NEGATIVO",
      color: { argb: COLOR_TEXTO_ESTADO[estado] },
      size: 10,
    };
    celdaEstado.alignment = { horizontal: "center" };
    // La diferencia se resalta solo cuando es sobrante, única alerta de la especificación.
    if (estado === "SOBRANTE") {
      hoja.getCell(fila, 13).font = { bold: true, color: { argb: COLOR_TEXTO_ESTADO.SOBRANTE } };
    }
  });

  const ultima = primera + lista.length - 1;
  if (lista.length) {
    const total = hoja.getCell(ultima + 1, 1);
    total.value = "TOTAL";
    total.font = { bold: true };
    for (const columna of [6, 7, 8, 9, 10, 11, 12, 15]) {
      const letra = hoja.getColumn(columna).letter;
      const celda = hoja.getCell(ultima + 1, columna);
      celda.value = { formula: `SUM(${letra}${primera}:${letra}${ultima})` };
      celda.font = { bold: true };
      celda.numFmt = columna === 15 ? MONEDA : CANTIDAD;
      celda.border = { top: { style: "medium", color: { argb: AZUL } } };
    }
    hoja.autoFilter = { from: { row: primera - 1, column: 1 }, to: { row: ultima, column: COLUMNAS.length } };
  }

  hoja.views = [{ state: "frozen", xSplit: 3, ySplit: primera - 1 }];
  ajustarAnchos(hoja, [18, 16, 34, 22, 10, 12, 14, 13, 10, 13, 15, 13, 11, 14, 16, 20]);
}

const SIGNIFICADOS = {
  NEGATIVO: "Material físico sin factura del proveedor; se acumula para el pedido mayor",
  OK: "Conteo físico igual al stock teórico",
  SALIDA: "Conteo menor al teórico: salida o consumo no registrado",
  SOBRANTE: "Conteo mayor al teórico: revisar facturas, conteo o material sin facturar",
  PENDIENTE: "Sin conteo físico registrado en el mes",
};

function hojaResumen(libro, periodo, totales, lista, cerrado, fechaCierre) {
  const hoja = libro.addWorksheet("Resumen");
  let fila = titulo(hoja, `Resumen del periodo ${periodo}`, 3) + 1;

  const generales = [
    ["Estado del periodo", cerrado ? "Cerrado" : "En curso", null],
    ["Fecha de cierre", fechaCierre ? formatearFechaHora(fechaCierre) : "—", null],
    ["Productos en el catálogo", lista.length, CANTIDAD],
    ["Valor de bodega (conteo × costo)", totales.valor_bodega, MONEDA],
    ["Unidades en negativo (sin facturar)", totales.total_negativos, CANTIDAD],
    ["Valor del material sin facturar", totales.valor_negativos, MONEDA],
    ["Total entradas facturadas", totales.recibido, CANTIDAD],
    ["Total salidas diarias", totales.despachado, CANTIDAD],
  ];
  for (const [etiqueta, valor, formato] of generales) {
    hoja.getCell(fila, 1).value = etiqueta;
    hoja.getCell(fila, 1).font = { bold: true, size: 10 };
    const celda = hoja.getCell(fila, 2);
    celda.value = valor;
    if (formato) celda.numFmt = formato;
    fila += 1;
  }

  fila += 1;
  hoja.getCell(fila, 1).value = "Semáforo de conciliación";
  hoja.getCell(fila, 1).font = { bold: true, size: 11, color: { argb: AZUL } };
  fila = encabezadoTabla(hoja, fila + 1, ["Estado", "Productos", "Significado"]);

  for (const estado of ESTADOS_FILA) {
    const etiqueta = hoja.getCell(fila, 1);
    etiqueta.value = TEXTO_ESTADO[estado] ?? estado;
    etiqueta.fill = RELLENO_ESTADO[estado];
    etiqueta.font = {
      bold: estado === "SOBRANTE" || estado === "NEGATIVO",
      color: { argb: COLOR_TEXTO_ESTADO[estado] },
      size: 10,
    };
    etiqueta.border = BORDE;
    const cantidadCelda = hoja.getCell(fila, 2);
    cantidadCelda.value = totales.estados[estado];
    cantidadCelda.alignment = { horizontal: "center" };
    cantidadCelda.border = BORDE;
    const significado = hoja.getCell(fila, 3);
    significado.value = SIGNIFICADOS[estado];
    significado.border = BORDE;
    fila += 1;
  }

  ajustarAnchos(hoja, [36, 22, 74]);
}

async function hojaDespachos(libro, db, inicio, fin) {
  const hoja = libro.addWorksheet("Despachos por dependencia");
  let fila = titulo(hoja, "Consumo del mes por dependencia", 5) + 1;
  fila = encabezadoTabla(hoja, fila, ["Dependencia", "Producto", "Unidades", "De ellas sin facturar", "Costo acumulado"]);

  const consultadas = await filas(
    db,
    `SELECT dep.nombre AS dependencia, p.nombre AS producto,
            SUM(d.cantidad) AS cantidad, SUM(d.cantidad_negativa) AS negativa, SUM(d.costo_total) AS costo
       FROM despachos_diarios d
       JOIN dependencias dep ON dep.id = d.dependencia_id
       JOIN productos p ON p.id = d.producto_id
      WHERE d.fecha >= $1 AND d.fecha < $2
      GROUP BY dep.nombre, p.nombre
      ORDER BY dep.nombre, p.nombre`,
    [inicio, fin],
  );

  const primera = fila;
  consultadas.forEach((c, indice) => {
    const valores = [c.dependencia, c.producto, c.cantidad, c.negativa, c.costo];
    valores.forEach((valor, i) => {
      const celda = hoja.getCell(fila, i + 1);
      celda.value = valor;
      celda.border = BORDE;
      if (i === 2 || i === 3) celda.numFmt = CANTIDAD;
      if (i === 4) celda.numFmt = MONEDA;
      if (indice % 2) celda.fill = relleno(GRIS_SUAVE);
    });
    fila += 1;
  });

  if (consultadas.length) {
    hoja.getCell(fila, 1).value = "TOTAL";
    hoja.getCell(fila, 1).font = { bold: true };
    for (const columna of [3, 4, 5]) {
      const letra = hoja.getColumn(columna).letter;
      const celda = hoja.getCell(fila, columna);
      celda.value = { formula: `SUM(${letra}${primera}:${letra}${fila - 1})` };
      celda.font = { bold: true };
      celda.numFmt = columna === 5 ? MONEDA : CANTIDAD;
      celda.border = { top: { style: "medium", color: { argb: AZUL } } };
    }
    hoja.autoFilter = { from: { row: primera - 1, column: 1 }, to: { row: fila - 1, column: 5 } };
  } else {
    const aviso = hoja.getCell(fila, 1);
    aviso.value = "No hubo despachos en el periodo.";
    aviso.font = { italic: true, color: { argb: "FF808080" } };
  }

  hoja.views = [{ state: "frozen", xSplit: 0, ySplit: primera - 1 }];
  ajustarAnchos(hoja, [26, 38, 14, 22, 20]);
}

/** Arma el .xlsx del periodo y devuelve sus bytes. */
export async function libroDelPeriodo(db, periodo) {
  const { inicio, fin } = limitesPeriodo(periodo);
  const cierre = await una(db, "SELECT id, fecha_cierre FROM cierres_mensuales WHERE mes_periodo = $1", [periodo]);
  let lista;
  let cerrado = false;
  let fechaCierre = null;
  if (cierre) {
    const detalles = await filas(
      db,
      `SELECT producto_id, nombre, categoria, dependencia, proveedor, unidad, stock_minimo, saldo_inicial,
              recibido, despachado, ajuste, stock_teorico, cantidad_negativos, conteo_fisico, diferencia,
              costo_unitario
         FROM cierre_detalles WHERE cierre_id = $1 ORDER BY id`,
      [cierre.id],
    );
    lista = filasCierre(detalles);
    cerrado = true;
    fechaCierre = cierre.fecha_cierre;
  } else {
    lista = await filasPeriodo(db, periodo);
  }
  lista.sort((a, b) => comparar(a.dependencia, b.dependencia) || comparar(a.nombre, b.nombre));

  const libro = new ExcelJS.Workbook();
  libro.creator = "Inventario Acuasan";
  libro.title = `Conciliación de inventario ${periodo}`;
  hojaConciliacion(libro, periodo, lista, cerrado, fechaCierre);
  hojaResumen(libro, periodo, resumenFilas(lista), lista, cerrado, fechaCierre);
  await hojaDespachos(libro, db, inicio, fin);
  return Buffer.from(await libro.xlsx.writeBuffer());
}
