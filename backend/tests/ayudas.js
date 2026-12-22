// Entorno de pruebas: una base aparte (su nombre debe contener "_test") y un servidor
// temporal en un puerto libre. Equivale a conftest.py y helpers.py del proyecto anterior.

const URL_PRUEBAS =
  process.env.TEST_DATABASE_URL ?? "postgresql://inventario:inventario@localhost:5433/inventario_test";
if (!URL_PRUEBAS.includes("_test")) {
  throw new Error("TEST_DATABASE_URL debe apuntar a una base cuyo nombre contenga _test");
}
// Debe fijarse antes de importar la configuración del proyecto.
process.env.DATABASE_URL = URL_PRUEBAS;

const { pool } = await import("../src/db/pool.js");
const { migrar } = await import("../src/db/migrar.js");
const { crearApp } = await import("../src/app.js");
const { periodoActual: periodoDelReloj } = await import("../src/util/fechas.js");

let servidor = null;
let base = "";

/**
 * Crea el esquema desde cero y levanta el servidor. Llamar una vez por archivo de pruebas.
 * `extraerPaginas` reemplaza al lector de PDF (las pruebas no necesitan OCR).
 */
export async function preparar({ extraerPaginas } = {}) {
  await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  await migrar();
  await new Promise((resolver) => {
    servidor = crearApp({ extraerPaginas }).listen(0, "127.0.0.1", () => {
      base = `http://127.0.0.1:${servidor.address().port}`;
      resolver();
    });
  });
}

export async function cerrar() {
  await new Promise((resolver) => servidor.close(resolver));
  await pool.end();
}

/** Vacía todas las tablas (sin borrar el esquema). */
export async function limpiar() {
  const { rows } = await pool.query(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'schema_migrations'",
  );
  if (rows.length) {
    const lista = rows.map((r) => `"${r.tablename}"`).join(", ");
    await pool.query(`TRUNCATE ${lista} RESTART IDENTITY CASCADE`);
  }
}

/** Cliente HTTP que devuelve { status, headers, body, buffer }. body es JSON si la respuesta lo es. */
export function cliente() {
  async function pedir(metodo, ruta, { json, formulario, params } = {}) {
    const url = new URL(ruta, base);
    if (params) url.search = new URLSearchParams(params).toString();
    const opciones = { method: metodo, headers: {} };
    if (json !== undefined) {
      opciones.headers["Content-Type"] = "application/json";
      opciones.body = JSON.stringify(json);
    }
    if (formulario) opciones.body = formulario;
    const respuesta = await fetch(url, opciones);
    const buffer = Buffer.from(await respuesta.arrayBuffer());
    const tipo = respuesta.headers.get("content-type") ?? "";
    const body = tipo.includes("application/json") ? JSON.parse(buffer.toString("utf8") || "null") : buffer;
    return { status: respuesta.status, headers: respuesta.headers, body, buffer };
  }
  return {
    get: (ruta, params) => pedir("GET", ruta, { params }),
    post: (ruta, json) => pedir("POST", ruta, { json }),
    put: (ruta, json) => pedir("PUT", ruta, { json }),
    del: (ruta) => pedir("DELETE", ruta),
    postForm: (ruta, formulario) => pedir("POST", ruta, { formulario }),
  };
}

/** Respuesta 200/201 esperada; devuelve el cuerpo. */
export async function crear(c, ruta, datos) {
  const respuesta = await c.post(ruta, datos);
  if (![200, 201].includes(respuesta.status)) {
    throw new Error(`POST ${ruta} respondió ${respuesta.status}: ${JSON.stringify(respuesta.body)}`);
  }
  return respuesta.body;
}

/** Escenario mínimo: una dependencia con un producto, su proveedor y el precio pactado (400.000 c/u). */
export async function escenarioBase(c) {
  const dependencia = await crear(c, "/api/dependencias", { nombre: "Obra Civil" });
  const otra = await crear(c, "/api/dependencias", { nombre: "Aseo" });
  const categoria = await crear(c, "/api/categorias", { nombre: "Pintura" });
  const proveedor = await crear(c, "/api/proveedores", {
    nombre: "Pinturas Andina",
    nit: "900333444-2",
    contrato_ref: "CTR-2026-002",
    monto_minimo_pedido: 2000000,
  });
  const producto = await crear(c, "/api/productos", {
    nombre: "Pote de pintura",
    categoria_id: categoria.id,
    unidad: "pote",
    stock_minimo: 10,
    despacho_mensual: 20,
    dependencia_id: dependencia.id,
    proveedor_id: proveedor.id,
  });
  const precio = await c.put("/api/precios", {
    producto_id: producto.id,
    proveedor_id: proveedor.id,
    costo_unitario: 400000,
  });
  if (precio.status !== 200) throw new Error(`No se pudo fijar el precio: ${JSON.stringify(precio.body)}`);
  const cuadrilla = await crear(c, "/api/cuadrillas", { nombre: "Cuadrilla 1", dependencia_id: dependencia.id });
  return {
    dependencia,
    otra_dependencia: otra,
    categoria,
    proveedor,
    producto,
    cuadrilla,
  };
}

/** Prepara una prueba: base vacía y escenario base listo. */
export async function fixture() {
  await limpiar();
  const c = cliente();
  const escenario = await escenarioBase(c);
  return { cliente: c, base: escenario };
}

/** Registra una factura de una línea para el producto del escenario base. */
export function facturar(c, base, cantidad, { costo = 400000, numero = "FE-001", fecha, ...extra } = {}) {
  const datos = {
    numero_factura: numero,
    proveedor_id: base.proveedor.id,
    lineas: [
      {
        producto_id: base.producto.id,
        dependencia_id: base.dependencia.id,
        cantidad,
        costo_unitario: costo,
      },
    ],
    ...extra,
  };
  if (fecha !== undefined) datos.fecha = fecha;
  return c.post("/api/facturas", datos);
}

export function despachar(c, base, cantidad, extra = {}) {
  return c.post("/api/despachos", {
    dependencia_id: base.dependencia.id,
    producto_id: base.producto.id,
    cantidad,
    ...extra,
  });
}

export async function productoDe(c, productoId) {
  const lista = (await c.get("/api/productos")).body;
  const producto = lista.find((p) => p.id === productoId);
  if (!producto) throw new Error(`el producto ${productoId} no aparece en /api/productos`);
  return producto;
}

export async function stockDe(c, productoId) {
  const lista = (await c.get("/api/stock")).body;
  const fila = lista.find((f) => f.producto_id === productoId);
  if (!fila) throw new Error(`el producto ${productoId} no aparece en /api/stock`);
  return fila;
}

export function contar(c, periodo, productoId, cantidad) {
  return c.put(`/api/conteos/mensual/${periodo}/${productoId}`, { cantidad_fisica: cantidad });
}

export async function filaInventario(c, periodo, productoId) {
  const inventario = (await c.get("/api/inventario", { mes: periodo })).body;
  return inventario.filas.find((f) => f.producto_id === productoId);
}

export const periodoActual = periodoDelReloj;

/** Igualdad con tolerancia (equivale a pytest.approx). */
export function cerca(actual, esperado) {
  if (typeof actual !== "number" || Math.abs(actual - esperado) > 1e-6) {
    throw new Error(`se esperaba ${esperado} y llegó ${actual}`);
  }
}
