// Aislamiento estricto por dependencia (especificación, sección 2 y regla de integridad 3).
//
// Un insumo asignado a una dependencia no puede mezclarse ni despacharse a otra.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { cerca, cerrar, crear, despachar, facturar, fixture, preparar, productoDe } from "./ayudas.js";

before(() => preparar());
after(() => cerrar());

test("despacho a otra dependencia se rechaza", async () => {
  const { cliente: c, base } = await fixture();
  await facturar(c, base, 50);
  const respuesta = await c.post("/api/despachos", {
    dependencia_id: base.otra_dependencia.id,
    producto_id: base.producto.id,
    cantidad: 5,
  });
  assert.equal(respuesta.status, 400);
  assert.match(respuesta.body.detail, /otra dependencia/);
  cerca((await productoDe(c, base.producto.id)).stock_facturado, 50);
});

test("factura a otra dependencia se rechaza", async () => {
  const { cliente: c, base } = await fixture();
  const respuesta = await c.post("/api/facturas", {
    numero_factura: "FE-X",
    proveedor_id: base.proveedor.id,
    lineas: [
      {
        producto_id: base.producto.id,
        dependencia_id: base.otra_dependencia.id,
        cantidad: 10,
        costo_unitario: 400000,
      },
    ],
  });
  assert.equal(respuesta.status, 400);
  assert.match(respuesta.body.detail, /otra dependencia/);
  cerca((await productoDe(c, base.producto.id)).stock_facturado, 0);
});

test("el catálogo se filtra por dependencia", async () => {
  const { cliente: c, base } = await fixture();
  await crear(c, "/api/productos", {
    nombre: "Escoba",
    categoria_id: base.categoria.id,
    dependencia_id: base.otra_dependencia.id,
  });
  const propios = (await c.get("/api/productos", { dependencia_id: base.dependencia.id })).body;
  assert.deepEqual(
    propios.map((p) => p.nombre),
    ["Pote de pintura"],
  );
  const ajenos = (await c.get("/api/productos", { dependencia_id: base.otra_dependencia.id })).body;
  assert.deepEqual(
    ajenos.map((p) => p.nombre),
    ["Escoba"],
  );
});

test("cuadrilla de otra dependencia se rechaza", async () => {
  const { cliente: c, base } = await fixture();
  await facturar(c, base, 50);
  const ajena = await crear(c, "/api/cuadrillas", {
    nombre: "Cuadrilla de aseo",
    dependencia_id: base.otra_dependencia.id,
  });
  const respuesta = await despachar(c, base, 5, { cuadrilla_id: ajena.id });
  assert.equal(respuesta.status, 400);
  assert.match(respuesta.body.detail, /no pertenece/);
});

test("producto sin dependencia no se crea", async () => {
  const { cliente: c, base } = await fixture();
  const respuesta = await c.post("/api/productos", {
    nombre: "Sin dueño",
    categoria_id: base.categoria.id,
  });
  assert.equal(respuesta.status, 422);
});

test("no se cambia la dependencia con stock pendiente", async () => {
  const { cliente: c, base } = await fixture();
  await facturar(c, base, 10);
  const producto = base.producto;
  const respuesta = await c.put(`/api/productos/${producto.id}`, {
    nombre: producto.nombre,
    categoria_id: base.categoria.id,
    unidad: producto.unidad,
    dependencia_id: base.otra_dependencia.id,
    proveedor_id: base.proveedor.id,
  });
  assert.equal(respuesta.status, 409);
  assert.equal((await productoDe(c, producto.id)).dependencia_id, base.dependencia.id);
});

test("el acumulado de la dependencia suma unidades y costo", async () => {
  const { cliente: c, base } = await fixture();
  await facturar(c, base, 50);
  await despachar(c, base, 12);
  await despachar(c, base, 8);
  const acumulado = (await c.get(`/api/dependencias/${base.dependencia.id}/acumulado`)).body;
  const fila = acumulado.productos.find((p) => p.producto_id === base.producto.id);
  cerca(fila.cantidad, 20);
  cerca(acumulado.costo_total, 20 * 400000);
});
