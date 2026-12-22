// Escaneo de facturas en PDF y guardado con su soporte.
//
// El lector real (PDF + OCR) se reemplaza por uno falso: estas pruebas cubren la API, no el OCR.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { cerca, cerrar, fixture, preparar, productoDe } from "./ayudas.js";

const PDF = Buffer.from("%PDF-1.4 contenido de prueba");
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

/** Borrador que devolvería el lector para una factura de una página. */
const borrador = () => ({
  pagina: 1,
  pdf: PDF,
  encabezado: {
    numero_factura: "FVEL331",
    fecha: "2026-12-14",
    nit_proveedor: "900333444",
    proveedor_nombre: "PINTURAS ANDINA",
  },
  lineas: [
    {
      descripcion: "POTE DE PINTURA",
      cantidad: 50,
      costo_unitario: 400000,
      total: 20000000,
      cuadra: true,
    },
  ],
  subtotal_leido: null,
  suma_lineas: 20000000,
  advertencias: [],
});

before(() => preparar({ extraerPaginas: async () => [borrador()] }));
after(() => cerrar());

/** Factura registrada a partir del borrador revisado. */
function facturaDe(base, numero = "FVEL331") {
  return {
    numero_factura: numero,
    proveedor_id: base.proveedor.id,
    fecha: "2026-12-14",
    lineas: [
      {
        producto_id: base.producto.id,
        dependencia_id: base.dependencia.id,
        cantidad: 50,
        costo_unitario: 400000,
      },
    ],
  };
}

function formularioEscaneo(dependenciaId, nombre, contenido, tipo) {
  const formulario = new FormData();
  formulario.append("dependencia_id", String(dependenciaId));
  formulario.append("archivo", new Blob([contenido], { type: tipo }), nombre);
  return formulario;
}

function formularioSoporte(datos, nombre, contenido, tipo) {
  const formulario = new FormData();
  formulario.append("datos", JSON.stringify(datos));
  formulario.append("archivo", new Blob([contenido], { type: tipo }), nombre);
  return formulario;
}

test("escanear devuelve borrador con proveedor y producto sugeridos", async () => {
  const { cliente: c, base } = await fixture();
  const respuesta = await c.postForm(
    "/api/facturas/escanear",
    formularioEscaneo(base.dependencia.id, "FVEL331.pdf", PDF, "application/pdf"),
  );
  assert.equal(respuesta.status, 200, JSON.stringify(respuesta.body));
  const datos = respuesta.body;
  assert.equal(datos.facturas.length, 1);
  const factura = datos.facturas[0];
  assert.equal(factura.encabezado.proveedor_id, base.proveedor.id);
  assert.equal(factura.lineas[0].producto_id, base.producto.id);
  assert.deepEqual(factura.advertencias, []);
  assert.ok(Buffer.from(factura.pdf_base64, "base64").equals(PDF));
});

test("escanear rechaza un archivo que no es PDF", async () => {
  const { cliente: c, base } = await fixture();
  const respuesta = await c.postForm(
    "/api/facturas/escanear",
    formularioEscaneo(base.dependencia.id, "foto.png", PNG, "image/png"),
  );
  assert.equal(respuesta.status, 400);
});

test("escanear avisa si la dependencia no existe", async () => {
  const { cliente: c } = await fixture();
  const respuesta = await c.postForm(
    "/api/facturas/escanear",
    formularioEscaneo(9999, "f.pdf", PDF, "application/pdf"),
  );
  assert.equal(respuesta.status, 400);
});

test("guardar factura con PDF suma stock y permite descargarlo", async () => {
  const { cliente: c, base } = await fixture();
  const respuesta = await c.postForm(
    "/api/facturas/con-soporte",
    formularioSoporte(facturaDe(base), "FVEL331.pdf", PDF, "application/pdf"),
  );
  assert.equal(respuesta.status, 201, JSON.stringify(respuesta.body));
  const soporteId = respuesta.body.soporte_id;

  const descarga = await c.get(`/api/facturas/soportes/${soporteId}`);
  assert.equal(descarga.status, 200);
  assert.ok(descarga.buffer.equals(PDF));
  assert.equal(descarga.headers.get("content-type"), "application/pdf");

  const listado = (await c.get("/api/facturas")).body;
  assert.equal(listado[0].soporte_id, soporteId);
  cerca((await productoDe(c, base.producto.id)).stock_facturado, 50);
});

test("factura repetida no guarda otro PDF", async () => {
  const { cliente: c, base } = await fixture();
  const primera = await c.postForm(
    "/api/facturas/con-soporte",
    formularioSoporte(facturaDe(base), "a.pdf", PDF, "application/pdf"),
  );
  assert.equal(primera.status, 201, JSON.stringify(primera.body));

  const segunda = await c.postForm(
    "/api/facturas/con-soporte",
    formularioSoporte(facturaDe(base), "b.pdf", Buffer.from("otro"), "application/pdf"),
  );
  assert.equal(segunda.status, 409);

  const listado = (await c.get("/api/facturas")).body;
  assert.equal(listado.length, 1);
  cerca((await productoDe(c, base.producto.id)).stock_facturado, 50);
});

test("guardar sin líneas no registra nada", async () => {
  const { cliente: c, base } = await fixture();
  const datos = facturaDe(base);
  datos.lineas = [];
  const respuesta = await c.postForm(
    "/api/facturas/con-soporte",
    formularioSoporte(datos, "a.pdf", PDF, "application/pdf"),
  );
  assert.equal(respuesta.status, 400);
});
