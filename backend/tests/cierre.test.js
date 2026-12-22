// Paso 4: cierre mensual, historial inmutable e integridad transaccional.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import {
  cerca,
  cerrar,
  contar,
  crear,
  despachar,
  facturar,
  filaInventario,
  fixture,
  periodoActual,
  preparar,
  productoDe,
} from "./ayudas.js";

before(() => preparar());
after(() => cerrar());

test("no se cierra un mes sin conteo", async () => {
  const { cliente: c, base } = await fixture();
  await facturar(c, base, 50);
  const respuesta = await c.post(`/api/cierres/${periodoActual()}`);
  assert.equal(respuesta.status, 400);
  assert.match(respuesta.body.detail, /conteo físico/);
});

test("no se cierra con productos sin contar", async () => {
  const { cliente: c, base } = await fixture();
  await facturar(c, base, 50);
  await crear(c, "/api/productos", {
    nombre: "Brocha",
    categoria_id: base.categoria.id,
    dependencia_id: base.dependencia.id,
  });
  const periodo = periodoActual();
  await contar(c, periodo, base.producto.id, 50);
  const respuesta = await c.post(`/api/cierres/${periodo}`);
  assert.equal(respuesta.status, 400);
  assert.match(respuesta.body.detail, /Brocha/);
});

test("el cierre guarda la foto del periodo", async () => {
  const { cliente: c, base } = await fixture();
  await facturar(c, base, 50);
  await despachar(c, base, 20);
  const periodo = periodoActual();
  await contar(c, periodo, base.producto.id, 30);

  const respuesta = await c.post(`/api/cierres/${periodo}`);
  assert.equal(respuesta.status, 201);
  cerca(respuesta.body.valor_total_bodega, 30 * 400000);

  const inventario = (await c.get("/api/inventario", { mes: periodo })).body;
  assert.equal(inventario.cerrado, true);
  cerca(inventario.filas[0].stock_teorico, 30);
  cerca(inventario.totales.valor_bodega, 30 * 400000);
});

test("un mes cerrado no se cierra dos veces", async () => {
  const { cliente: c, base } = await fixture();
  await facturar(c, base, 50);
  const periodo = periodoActual();
  await contar(c, periodo, base.producto.id, 50);
  assert.equal((await c.post(`/api/cierres/${periodo}`)).status, 201);
  const repetido = await c.post(`/api/cierres/${periodo}`);
  assert.equal(repetido.status, 409);
});

test("un mes cerrado no admite movimientos ni correcciones", async () => {
  const { cliente: c, base } = await fixture();
  await facturar(c, base, 50);
  const periodo = periodoActual();
  await contar(c, periodo, base.producto.id, 50);
  await c.post(`/api/cierres/${periodo}`);

  assert.equal((await despachar(c, base, 1)).status, 409);
  assert.equal((await facturar(c, base, 1, { numero: "FE-999" })).status, 409);
  assert.equal((await contar(c, periodo, base.producto.id, 49)).status, 409);
  const ajuste = await c.post("/api/ajustes", {
    producto_id: base.producto.id,
    cantidad: -1,
    motivo: "tardío",
  });
  assert.equal(ajuste.status, 409);
});

test("la foto del cierre no cambia si el catálogo cambia", async () => {
  const { cliente: c, base } = await fixture();
  await facturar(c, base, 50);
  const periodo = periodoActual();
  await contar(c, periodo, base.producto.id, 50);
  await c.post(`/api/cierres/${periodo}`);

  await c.put(`/api/productos/${base.producto.id}`, {
    nombre: "Pote de pintura (renombrado)",
    categoria_id: base.categoria.id,
    unidad: "pote",
    dependencia_id: base.dependencia.id,
    proveedor_id: base.proveedor.id,
  });
  const fila = await filaInventario(c, periodo, base.producto.id);
  assert.equal(fila.nombre, "Pote de pintura");
});

test("la factura repetida se rechaza completa", async () => {
  const { cliente: c, base } = await fixture();
  assert.equal((await facturar(c, base, 10, { numero: "FE-001" })).status, 201);
  const repetida = await facturar(c, base, 10, { numero: "FE-001" });
  assert.equal(repetida.status, 409);
  cerca((await productoDe(c, base.producto.id)).stock_facturado, 10);
});

test("una línea inválida revierte toda la factura", async () => {
  // Transacción atómica: si una línea falla, ninguna entra.
  const { cliente: c, base } = await fixture();
  const ajeno = await crear(c, "/api/productos", {
    nombre: "Escoba",
    categoria_id: base.categoria.id,
    dependencia_id: base.otra_dependencia.id,
  });
  const respuesta = await c.post("/api/facturas", {
    numero_factura: "FE-MIXTA",
    proveedor_id: base.proveedor.id,
    lineas: [
      {
        producto_id: base.producto.id,
        dependencia_id: base.dependencia.id,
        cantidad: 10,
        costo_unitario: 400000,
      },
      {
        producto_id: ajeno.id,
        dependencia_id: base.dependencia.id, // dependencia equivocada
        cantidad: 5,
        costo_unitario: 1000,
      },
    ],
  });
  assert.equal(respuesta.status, 400);
  cerca((await productoDe(c, base.producto.id)).stock_facturado, 0);
  assert.deepEqual((await c.get("/api/facturas")).body, []);
});

test("el ajuste no deja el stock en negativo", async () => {
  const { cliente: c, base } = await fixture();
  await facturar(c, base, 10);
  const respuesta = await c.post("/api/ajustes", {
    producto_id: base.producto.id,
    cantidad: -15,
    motivo: "prueba",
  });
  assert.equal(respuesta.status, 400);
  cerca((await productoDe(c, base.producto.id)).stock_facturado, 10);
});
