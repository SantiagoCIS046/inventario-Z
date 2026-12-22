import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import * as t from "./ayudas.js";

before(() => t.preparar());
after(() => t.cerrar());

it("un nombre repetido responde 409", async () => {
  const { cliente, base } = await t.fixture();
  const respuesta = await cliente.post("/api/categorias", { nombre: base.categoria.nombre });
  assert.equal(respuesta.status, 409);
});

it("editar una categoría cambia su nombre", async () => {
  const { cliente, base } = await t.fixture();
  const respuesta = await cliente.put(`/api/categorias/${base.categoria.id}`, { nombre: "Tuberías" });
  assert.equal(respuesta.status, 200);
  assert.equal(respuesta.body.nombre, "Tuberías");
});

it("no se puede eliminar una categoría en uso", async () => {
  const { cliente, base } = await t.fixture();
  const respuesta = await cliente.del(`/api/categorias/${base.categoria.id}`);
  assert.equal(respuesta.status, 409);
});

it("se puede eliminar un producto sin registros", async () => {
  const { cliente, base } = await t.fixture();
  const otro = await t.crear(cliente, "/api/productos", {
    nombre: "Temporal",
    categoria_id: base.categoria.id,
    unidad: "u",
    dependencia_id: base.dependencia.id,
  });
  assert.equal((await cliente.del(`/api/productos/${otro.id}`)).status, 204);
  const ids = (await cliente.get("/api/productos")).body.map((p) => p.id);
  assert.ok(!ids.includes(otro.id));
});

it("no se puede eliminar una dependencia con productos", async () => {
  const { cliente, base } = await t.fixture();
  const respuesta = await cliente.del(`/api/dependencias/${base.dependencia.id}`);
  assert.equal(respuesta.status, 409);
});

it("guardar un precio dos veces lo actualiza en lugar de duplicarlo", async () => {
  const { cliente, base } = await t.fixture();
  const p = base.producto.id;
  const prov = base.proveedor.id;
  await cliente.put("/api/precios", { producto_id: p, proveedor_id: prov, costo_unitario: 450000 });
  const precios = (await cliente.get("/api/precios")).body.filter((x) => x.producto_id === p);
  assert.equal(precios.length, 1);
  assert.equal(precios[0].costo_unitario, 450000);
});

it("el proveedor guarda contrato, NIT y monto mínimo", async () => {
  const { cliente, base } = await t.fixture();
  const proveedor = (await cliente.get("/api/proveedores")).body.find((p) => p.id === base.proveedor.id);
  assert.equal(proveedor.contrato_ref, "CTR-2026-002");
  assert.equal(proveedor.monto_minimo_pedido, 2000000);
  assert.equal(proveedor.nit, "900333444-2");
});

it("un producto sin dependencia no se crea (422)", async () => {
  const { cliente, base } = await t.fixture();
  const respuesta = await cliente.post("/api/productos", {
    nombre: "Sin dueño",
    categoria_id: base.categoria.id,
  });
  assert.equal(respuesta.status, 422);
});

it("eliminar un producto con conteos se rechaza", async () => {
  const { cliente, base } = await t.fixture();
  await t.contar(cliente, t.periodoActual(), base.producto.id, 100);
  const respuesta = await cliente.del(`/api/productos/${base.producto.id}`);
  assert.equal(respuesta.status, 409);
});
