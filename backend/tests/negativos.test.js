// Ciclo de vida de los negativos (especificación, sección 4).
//
// Un negativo es material físico en bodega que el proveedor aún no ha facturado.
// Las tres fases: origen en el despacho, acumulación por proveedor y cruce al facturar.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { cerca, cerrar, despachar, facturar, fixture, preparar, productoDe, stockDe } from "./ayudas.js";

before(() => preparar());
after(() => cerrar());

test("despacho sobre el stock se rechaza sin confirmar negativo", async () => {
  const { cliente: c, base } = await fixture();
  await facturar(c, base, 10);
  const respuesta = await despachar(c, base, 15);
  assert.equal(respuesta.status, 400);
  assert.match(respuesta.body.detail, /insuficiente/);
  // Nada cambió: la operación completa se revirtió.
  const producto = await productoDe(c, base.producto.id);
  cerca(producto.stock_facturado, 10);
  cerca(producto.cantidad_negativos, 0);
});

test("despacho confirmado deja el faltante en negativos", async () => {
  // Fase 1: origen en el despacho. El stock facturado llega a 0, nunca a un valor negativo.
  const { cliente: c, base } = await fixture();
  await facturar(c, base, 10);
  const respuesta = await despachar(c, base, 15, { confirmar_negativo: true });
  assert.equal(respuesta.status, 201);
  cerca(respuesta.body.cantidad_negativa, 5);
  assert.equal(respuesta.body.es_negativo, true);

  const producto = await productoDe(c, base.producto.id);
  cerca(producto.stock_facturado, 0);
  cerca(producto.cantidad_negativos, 5);
});

test("el stock teórico descuenta los negativos", async () => {
  const { cliente: c, base } = await fixture();
  await facturar(c, base, 10);
  await despachar(c, base, 15, { confirmar_negativo: true });
  const fila = await stockDe(c, base.producto.id);
  cerca(fila.stock_facturado, 0);
  cerca(fila.cantidad_negativos, 5);
  cerca(fila.stock_teorico, -5);
});

test("cruce automático del ejemplo de la especificación", async () => {
  // Fase 3: 15 unidades en negativo + factura por 50 = negativos en 0 y 35 al stock.
  const { cliente: c, base } = await fixture();
  await facturar(c, base, 10, { numero: "FE-001" });
  await despachar(c, base, 25, { confirmar_negativo: true });
  const producto = await productoDe(c, base.producto.id);
  cerca(producto.cantidad_negativos, 15);
  cerca(producto.stock_facturado, 0);

  const respuesta = await facturar(c, base, 50, { numero: "FE-002" });
  assert.equal(respuesta.status, 201);
  const linea = respuesta.body.lineas[0];
  cerca(linea.negativos_cruzados, 15);
  cerca(linea.ingresa_a_stock, 35);
  cerca(linea.cantidad_negativos, 0);
  cerca(linea.stock_facturado, 35);
});

test("factura menor a la deuda liquida solo una parte", async () => {
  const { cliente: c, base } = await fixture();
  await facturar(c, base, 10, { numero: "FE-001" });
  await despachar(c, base, 30, { confirmar_negativo: true }); // 20 en negativo
  const respuesta = await facturar(c, base, 8, { numero: "FE-002" });
  const linea = respuesta.body.lineas[0];
  cerca(linea.negativos_cruzados, 8);
  cerca(linea.ingresa_a_stock, 0);
  cerca(linea.cantidad_negativos, 12);
  cerca(linea.stock_facturado, 0);
});

test("los negativos van a la bolsa de acumulación", async () => {
  // Fase 2: acumulación por proveedor, valorizada, frente al monto mínimo.
  const { cliente: c, base } = await fixture();
  await facturar(c, base, 10);
  await despachar(c, base, 15, { confirmar_negativo: true }); // 5 en negativo a $400.000

  const bolsa = (await c.get("/api/acumulacion")).body;
  const proveedor = bolsa.find((b) => b.proveedor_id === base.proveedor.id);
  const item = proveedor.items.find((i) => i.producto_id === base.producto.id);
  cerca(item.cantidad_negativos, 5);
  cerca(proveedor.monto_minimo, 2000000);
  // 5 negativos + reposición hasta el mínimo, todo valorizado al precio pactado.
  assert.ok(proveedor.monto_acumulado > 0);
  cerca(proveedor.faltante, Math.max(2000000 - proveedor.monto_acumulado, 0));
});

test("el despacho sin negativo no toca el contador", async () => {
  const { cliente: c, base } = await fixture();
  await facturar(c, base, 50);
  await despachar(c, base, 20);
  const producto = await productoDe(c, base.producto.id);
  cerca(producto.stock_facturado, 30);
  cerca(producto.cantidad_negativos, 0);
});
