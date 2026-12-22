// Exportación del cierre mensual a Excel (Fase 4 de la especificación).
//
// Cada prueba abre el archivo que devuelve la API y comprueba lo que quedó escrito dentro.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import {
  cerca,
  cerrar,
  contar,
  despachar,
  facturar,
  fixture,
  periodoActual,
  preparar,
} from "./ayudas.js";

const TIPO_EXCEL = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const HOJAS = ["Conciliación", "Resumen", "Despachos por dependencia"];

before(() => preparar());
after(() => cerrar());

async function descargar(c, periodo) {
  const respuesta = await c.get(`/api/cierres/${periodo}/excel`);
  assert.equal(respuesta.status, 200, respuesta.buffer.toString());
  return respuesta;
}

async function libroDe(c, periodo) {
  const libro = new ExcelJS.Workbook();
  await libro.xlsx.load((await descargar(c, periodo)).buffer);
  return libro;
}

/** Valor de la celda en la posición base 0 (las columnas se cuentan desde 0, como en la prueba original). */
const valor = (fila, indice) => fila.getCell(indice + 1).value;

/** Fila cuya celda de `columna` (base 1) coincide con el texto. */
function buscarFila(hoja, texto, columna = 3) {
  let encontrada = null;
  hoja.eachRow((fila) => {
    if (!encontrada && fila.getCell(columna).value === texto) encontrada = fila;
  });
  if (!encontrada) throw new Error(`no se encontró '${texto}' en la hoja ${hoja.name}`);
  return encontrada;
}

/** Pares etiqueta-valor de la hoja de resumen. */
function mapaResumen(hoja) {
  const mapa = {};
  hoja.eachRow((fila) => {
    const etiqueta = valor(fila, 0);
    if (etiqueta != null) mapa[etiqueta] = valor(fila, 1);
  });
  return mapa;
}

test("la descarga es un Excel con nombre del periodo", async () => {
  const { cliente: c, base } = await fixture();
  await facturar(c, base, 50);
  const periodo = periodoActual();
  const respuesta = await descargar(c, periodo);
  assert.equal(respuesta.headers.get("content-type"), TIPO_EXCEL);
  assert.ok(respuesta.headers.get("content-disposition").includes(`conciliacion-${periodo}.xlsx`));
  assert.equal(respuesta.buffer.subarray(0, 2).toString(), "PK"); // un .xlsx es un zip
});

test("el libro trae las tres hojas", async () => {
  const { cliente: c, base } = await fixture();
  await facturar(c, base, 50);
  const libro = await libroDe(c, periodoActual());
  assert.deepEqual(
    libro.worksheets.map((h) => h.name),
    HOJAS,
  );
});

test("la fila del producto lleva las cifras de la conciliación", async () => {
  const { cliente: c, base } = await fixture();
  await facturar(c, base, 50);
  await despachar(c, base, 20);
  const periodo = periodoActual();
  await contar(c, periodo, base.producto.id, 30);

  const hoja = (await libroDe(c, periodo)).getWorksheet("Conciliación");
  const fila = buscarFila(hoja, "Pote de pintura");
  assert.equal(valor(fila, 0), "Obra Civil"); // dependencia
  assert.equal(valor(fila, 5), 0); // saldo inicial
  assert.equal(valor(fila, 6), 50); // entradas facturadas
  assert.equal(valor(fila, 7), 20); // salidas diarias
  assert.equal(valor(fila, 9), 30); // stock teórico
  assert.equal(valor(fila, 11), 30); // conteo físico
  assert.equal(valor(fila, 12), 0); // diferencia
  cerca(valor(fila, 14), 30 * 400000); // valor de bodega
  assert.equal(valor(fila, 15), "OK");
});

test("los números se escriben como números, no como texto", async () => {
  // Si fueran texto, Excel no podría sumarlos ni totalizar la columna.
  const { cliente: c, base } = await fixture();
  await facturar(c, base, 50);
  const periodo = periodoActual();
  await contar(c, periodo, base.producto.id, 50);
  const hoja = (await libroDe(c, periodo)).getWorksheet("Conciliación");
  const fila = buscarFila(hoja, "Pote de pintura");
  for (const indice of [5, 6, 7, 9, 10, 11, 12, 13, 14]) {
    assert.equal(typeof valor(fila, indice), "number", `columna ${indice + 1} no es numérica`);
  }
});

test("el sobrante se marca con su texto de alerta", async () => {
  const { cliente: c, base } = await fixture();
  await facturar(c, base, 50);
  const periodo = periodoActual();
  await contar(c, periodo, base.producto.id, 53);

  const fila = buscarFila((await libroDe(c, periodo)).getWorksheet("Conciliación"), "Pote de pintura");
  assert.equal(valor(fila, 12), 3);
  assert.equal(valor(fila, 15), "SOBRANTE (ALERTA)");
});

test("el negativo se marca con su texto", async () => {
  const { cliente: c, base } = await fixture();
  await facturar(c, base, 10);
  await despachar(c, base, 25, { confirmar_negativo: true });
  const periodo = periodoActual();
  await contar(c, periodo, base.producto.id, 0);

  const fila = buscarFila((await libroDe(c, periodo)).getWorksheet("Conciliación"), "Pote de pintura");
  assert.equal(valor(fila, 10), 15); // negativos
  assert.equal(valor(fila, 15), "NEGATIVO (SIN FACT.)");
});

test("la hoja de resumen trae los totales", async () => {
  const { cliente: c, base } = await fixture();
  await facturar(c, base, 50);
  await despachar(c, base, 20);
  const periodo = periodoActual();
  await contar(c, periodo, base.producto.id, 30);

  const resumen = mapaResumen((await libroDe(c, periodo)).getWorksheet("Resumen"));
  cerca(resumen["Valor de bodega (conteo × costo)"], 30 * 400000);
  assert.equal(resumen["Estado del periodo"], "En curso");
  assert.equal(resumen["Total entradas facturadas"], 50);
  assert.equal(resumen["Total salidas diarias"], 20);
});

test("la hoja de despachos agrupa por dependencia", async () => {
  const { cliente: c, base } = await fixture();
  await facturar(c, base, 50);
  await despachar(c, base, 12);
  await despachar(c, base, 8);

  const hoja = (await libroDe(c, periodoActual())).getWorksheet("Despachos por dependencia");
  const fila = buscarFila(hoja, "Pote de pintura", 2);
  assert.equal(valor(fila, 0), "Obra Civil");
  assert.equal(valor(fila, 2), 20); // unidades del mes
  cerca(valor(fila, 4), 20 * 400000); // costo acumulado
});

test("un mes cerrado exporta la fotografía guardada", async () => {
  const { cliente: c, base } = await fixture();
  await facturar(c, base, 50);
  const periodo = periodoActual();
  await contar(c, periodo, base.producto.id, 50);
  assert.equal((await c.post(`/api/cierres/${periodo}`)).status, 201);

  const libro = await libroDe(c, periodo);
  const resumen = mapaResumen(libro.getWorksheet("Resumen"));
  assert.equal(resumen["Estado del periodo"], "Cerrado");
  assert.notEqual(resumen["Fecha de cierre"], "—");

  // El nombre del producto queda congelado aunque luego se renombre en el catálogo.
  await c.put(`/api/productos/${base.producto.id}`, {
    nombre: "Pote de pintura (otro nombre)",
    categoria_id: base.categoria.id,
    unidad: "pote",
    dependencia_id: base.dependencia.id,
    proveedor_id: base.proveedor.id,
  });
  const hoja = (await libroDe(c, periodo)).getWorksheet("Conciliación");
  assert.ok(buscarFila(hoja, "Pote de pintura"));
});

test("un mes sin datos devuelve un libro vacío pero válido", async () => {
  const { cliente: c } = await fixture();
  const libro = await libroDe(c, "2020-01");
  assert.deepEqual(
    libro.worksheets.map((h) => h.name),
    HOJAS,
  );
  const hoja = libro.getWorksheet("Despachos por dependencia");
  const textos = [];
  hoja.eachRow((fila) => textos.push(valor(fila, 0)));
  assert.ok(textos.includes("No hubo despachos en el periodo."));
});

test("un periodo mal escrito se rechaza", async () => {
  const { cliente: c } = await fixture();
  const respuesta = await c.get("/api/cierres/2026-13/excel");
  assert.equal(respuesta.status, 400);
});
