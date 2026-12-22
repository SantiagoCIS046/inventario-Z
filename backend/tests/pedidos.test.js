// Paso 1: orden de pedido, bolsa de acumulación y verificación contra contrato.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { cerca, cerrar, crear, despachar, facturar, fixture, preparar } from "./ayudas.js";

before(() => preparar());
after(() => cerrar());

/** Pedido de `cantidad` potes del producto del escenario base. */
function pedir(c, base, cantidad) {
  return c.post("/api/pedidos", {
    proveedor_id: base.proveedor.id,
    lineas: [{ producto_id: base.producto.id, cantidad }],
  });
}

test("pedido bajo el mínimo queda acumulando", async () => {
  // El proveedor no despacha hasta alcanzar su monto mínimo ($2.000.000).
  const { cliente: c, base } = await fixture();
  const pedido = (await pedir(c, base, 3)).body; // 3 x $400.000 = $1.200.000
  assert.equal(pedido.estado, "ACUMULANDO");
  cerca(pedido.total, 1200000);
  assert.ok(pedido.numero_orden.startsWith("OP-"));
});

test("pedido que alcanza el mínimo queda pendiente", async () => {
  const { cliente: c, base } = await fixture();
  const pedido = (await pedir(c, base, 5)).body; // $2.000.000
  assert.equal(pedido.estado, "PENDIENTE");
});

test("no se emite un pedido bajo el mínimo", async () => {
  const { cliente: c, base } = await fixture();
  const pedido = (await pedir(c, base, 3)).body;
  const respuesta = await c.post(`/api/pedidos/${pedido.id}/emitir`);
  assert.equal(respuesta.status, 400);
  assert.match(respuesta.body.detail.toLowerCase(), /faltan/);
});

test("agregar líneas hasta alcanzar el mínimo y emitir", async () => {
  const { cliente: c, base } = await fixture();
  const pedido = (await pedir(c, base, 3)).body;
  const ampliado = (
    await c.post(`/api/pedidos/${pedido.id}/lineas`, [{ producto_id: base.producto.id, cantidad: 6 }])
  ).body;
  cerca(ampliado.total, 2400000);
  const emitido = await c.post(`/api/pedidos/${pedido.id}/emitir`);
  assert.equal(emitido.status, 200);
  assert.equal(emitido.body.estado, "PENDIENTE");
});

test("ciclo completo de estados", async () => {
  // ACUMULANDO -> PENDIENTE -> VERIFICADO_CONTRATO -> FACTURADO.
  const { cliente: c, base } = await fixture();
  const pedido = (await pedir(c, base, 5)).body;
  assert.equal(pedido.estado, "PENDIENTE");

  const verificado = await c.post(`/api/pedidos/${pedido.id}/verificar-contrato`);
  assert.equal(verificado.status, 200);
  assert.equal(verificado.body.estado, "VERIFICADO_CONTRATO");

  const facturado = await facturar(c, base, 5, { numero: "FE-100", pedido_id: pedido.id });
  assert.equal(facturado.status, 201);
  assert.equal((await c.get(`/api/pedidos/${pedido.id}`)).body.estado, "FACTURADO");
});

test("no se factura un pedido sin verificar contrato", async () => {
  const { cliente: c, base } = await fixture();
  const pedido = (await pedir(c, base, 5)).body;
  const respuesta = await facturar(c, base, 5, { numero: "FE-101", pedido_id: pedido.id });
  assert.equal(respuesta.status, 400);
  assert.match(respuesta.body.detail, /verificado contra contrato/);
});

test("la verificación falla si el precio no coincide con el contrato", async () => {
  const { cliente: c, base } = await fixture();
  const pedido = (await pedir(c, base, 5)).body;
  await c.put("/api/precios", {
    producto_id: base.producto.id,
    proveedor_id: base.proveedor.id,
    costo_unitario: 450000,
  });
  const respuesta = await c.post(`/api/pedidos/${pedido.id}/verificar-contrato`);
  assert.equal(respuesta.status, 400);
  assert.match(respuesta.body.detail, /no coincide con el contrato/);
});

test("producto sin precio pactado no se pide", async () => {
  const { cliente: c, base } = await fixture();
  const otro = await crear(c, "/api/productos", {
    nombre: "Brocha",
    categoria_id: base.categoria.id,
    dependencia_id: base.dependencia.id,
  });
  const respuesta = await c.post("/api/pedidos", {
    proveedor_id: base.proveedor.id,
    lineas: [{ producto_id: otro.id, cantidad: 2 }],
  });
  assert.equal(respuesta.status, 400);
  assert.match(respuesta.body.detail, /precio pactado/);
});

test("la bolsa agrupa negativos y bajo mínimo por proveedor", async () => {
  const { cliente: c, base } = await fixture();
  await facturar(c, base, 10);
  await despachar(c, base, 14, { confirmar_negativo: true }); // 4 en negativo, stock en 0

  const bolsa = (await c.get("/api/acumulacion")).body;
  const proveedor = bolsa.find((b) => b.proveedor_id === base.proveedor.id);
  const item = proveedor.items.find((i) => i.producto_id === base.producto.id);
  // 4 negativos + reposición (despacho mensual 20 + mínimo 10 - stock 0) = 34
  cerca(item.cantidad_sugerida, 34);
  cerca(proveedor.monto_acumulado, 34 * 400000);
  assert.equal(proveedor.alcanza_minimo, true);
});
