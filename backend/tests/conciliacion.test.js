// Motor de cálculo y matriz de estados (especificación, sección 5).
//
//   Stock Teórico   = Saldo inicial + Entradas facturadas - Salidas diarias (+ ajustes)
//   Diferencia (Δ)  = Conteo físico - Stock Teórico
//   Valor de Bodega = Conteo físico x Costo unitario
//   CPP             = (Valor actual + Valor factura) / (Unid. actuales + Unid. factura)
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import {
  cerca,
  cerrar,
  contar,
  despachar,
  facturar,
  filaInventario,
  fixture,
  periodoActual,
  preparar,
} from "./ayudas.js";

before(() => preparar());
after(() => cerrar());

test("stock teórico y diferencia cero dan OK", async () => {
  const { cliente: c, base } = await fixture();
  await facturar(c, base, 50);
  await despachar(c, base, 20);
  const periodo = periodoActual();
  await contar(c, periodo, base.producto.id, 30);

  const fila = await filaInventario(c, periodo, base.producto.id);
  cerca(fila.recibido, 50);
  cerca(fila.despachado, 20);
  cerca(fila.stock_teorico, 30);
  cerca(fila.diferencia, 0);
  assert.equal(fila.estado, "OK");
});

test("conteo menor al teórico es salida y no alerta", async () => {
  const { cliente: c, base } = await fixture();
  await facturar(c, base, 50);
  await despachar(c, base, 20);
  const periodo = periodoActual();
  await contar(c, periodo, base.producto.id, 28);

  const fila = await filaInventario(c, periodo, base.producto.id);
  cerca(fila.diferencia, -2);
  assert.equal(fila.estado, "SALIDA");
});

test("conteo mayor al teórico es sobrante", async () => {
  // Única alerta roja de la matriz de estados.
  const { cliente: c, base } = await fixture();
  await facturar(c, base, 50);
  await despachar(c, base, 20);
  const periodo = periodoActual();
  await contar(c, periodo, base.producto.id, 33);

  const fila = await filaInventario(c, periodo, base.producto.id);
  cerca(fila.diferencia, 3);
  assert.equal(fila.estado, "SOBRANTE");
});

test("los negativos mandan sobre los demás estados", async () => {
  // Con negativos > 0 la fila se marca NEGATIVO (SIN FACT.), sin importar la diferencia.
  const { cliente: c, base } = await fixture();
  await facturar(c, base, 10);
  await despachar(c, base, 15, { confirmar_negativo: true });
  const periodo = periodoActual();
  await contar(c, periodo, base.producto.id, 0);

  const fila = await filaInventario(c, periodo, base.producto.id);
  cerca(fila.cantidad_negativos, 5);
  assert.equal(fila.estado, "NEGATIVO");
});

test("sin conteo la fila queda pendiente", async () => {
  const { cliente: c, base } = await fixture();
  await facturar(c, base, 50);
  const fila = await filaInventario(c, periodoActual(), base.producto.id);
  assert.equal(fila.conteo_fisico, null);
  assert.equal(fila.diferencia, null);
  assert.equal(fila.estado, "PENDIENTE");
});

test("el valor de bodega usa el conteo físico", async () => {
  const { cliente: c, base } = await fixture();
  await facturar(c, base, 50);
  const periodo = periodoActual();
  await contar(c, periodo, base.producto.id, 48);

  const fila = await filaInventario(c, periodo, base.producto.id);
  cerca(fila.costo_unitario, 400000);
  cerca(fila.valor, 48 * 400000);

  const inventario = (await c.get("/api/inventario", { mes: periodo })).body;
  cerca(inventario.totales.valor_bodega, 48 * 400000);
});

test("el ejemplo de costos de la especificación", async () => {
  // 50 potes de pintura por $20.000.000 COP.
  const { cliente: c, base } = await fixture();
  await facturar(c, base, 50, { costo: 400000 });
  const periodo = periodoActual();
  await contar(c, periodo, base.producto.id, 50);
  const fila = await filaInventario(c, periodo, base.producto.id);
  cerca(fila.valor, 20000000);
});

test("costo promedio ponderado", async () => {
  // 10 a $400.000 y 10 a $600.000 dan un promedio de $500.000.
  const { cliente: c, base } = await fixture();
  await facturar(c, base, 10, { costo: 400000, numero: "FE-001" });
  await facturar(c, base, 10, { costo: 600000, numero: "FE-002" });
  const periodo = periodoActual();
  await contar(c, periodo, base.producto.id, 20);

  const fila = await filaInventario(c, periodo, base.producto.id);
  cerca(fila.costo_unitario, 500000);
  cerca(fila.valor, 20 * 500000);
});

test("el cruce de negativos no entra en el promedio", async () => {
  // Solo el remanente que ingresa al stock pondera el costo.
  const { cliente: c, base } = await fixture();
  await facturar(c, base, 10, { costo: 400000, numero: "FE-001" });
  await despachar(c, base, 20, { confirmar_negativo: true }); // 10 en negativo, stock en 0
  await facturar(c, base, 20, { costo: 600000, numero: "FE-002" }); // cruza 10, ingresan 10

  const periodo = periodoActual();
  await contar(c, periodo, base.producto.id, 10);
  const fila = await filaInventario(c, periodo, base.producto.id);
  // El stock quedó vacío antes de la factura, así que el nuevo costo manda.
  cerca(fila.costo_unitario, 600000);
});

test("el ajuste entra en el teórico", async () => {
  const { cliente: c, base } = await fixture();
  await facturar(c, base, 50);
  const respuesta = await c.post("/api/ajustes", {
    producto_id: base.producto.id,
    cantidad: -3,
    motivo: "Material dañado en bodega",
  });
  assert.equal(respuesta.status, 201);
  const periodo = periodoActual();
  await contar(c, periodo, base.producto.id, 47);

  const fila = await filaInventario(c, periodo, base.producto.id);
  cerca(fila.ajuste, -3);
  cerca(fila.stock_teorico, 47);
  assert.equal(fila.estado, "OK");
});

test("el historial muestra a qué dependencia salió el material", async () => {
  const { cliente: c, base } = await fixture();
  await facturar(c, base, 50);
  await despachar(c, base, 20, { nota: "Reparación de fachada" });

  const historial = (await c.get("/api/historial", { producto_id: base.producto.id })).body;
  const tipos = historial.map((e) => e.tipo);
  assert.ok(tipos.includes("entrada") && tipos.includes("salida"));
  const salida = historial.find((e) => e.tipo === "salida");
  assert.equal(salida.dependencia, "Obra Civil");
  cerca(salida.cantidad, -20);
});
