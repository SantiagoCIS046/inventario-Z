// Carga datos de ejemplo para probar la aplicación.
//
// Uso (una sola vez, con la base vacía):
//     npm run seed
//
// Si ya existen categorías en la base, no hace nada. Las entradas, salidas y conteos de ejemplo
// se registran con los mismos servicios que usa la API, así que pasan todas las reglas.
//
// Escenario de prueba del mes en curso:
// - Cada dependencia tiene su propio catálogo (Aseo, Dirección Técnica, Mantenimiento Eléctrico).
// - Tres productos quedan en NEGATIVO (salieron sin factura) y no tienen conteo: el mes no se puede
//   cerrar hasta contarlos. El cable eléctrico alcanza el mínimo del proveedor para el Pedido Mayor.
// - Válvula de paso: SOBRANTE (contada de más). Detergente industrial: SALIDA / FALTANTE.
import { pool, transaccion, una } from "./db/pool.js";
import { migrar } from "./db/migrar.js";
import { DespachoIn, FacturaIn, validar } from "./esquemas.js";
import { registrarDespacho, registrarFactura } from "./servicios/operaciones.js";
import { periodoActual } from "./util/fechas.js";

const DEPENDENCIAS = ["Aseo", "Dirección Técnica", "Mantenimiento Eléctrico"];

const CUADRILLAS = [
  ["Cuadrilla de Aseo", "Aseo"],
  ["Cuadrilla Técnica", "Dirección Técnica"],
  ["Cuadrilla Eléctrica", "Mantenimiento Eléctrico"],
];

// nombre, contrato, NIT, monto mínimo de pedido (COP)
const PROVEEDORES = [
  ["Aseo Profesional S.A.S.", "CTR-2026-001", "900111222-1", 1500000],
  ["Ferretería Central", "CTR-2026-002", "900333444-2", 2000000],
  ["Pinturas Andina", "CTR-2026-003", "900555666-3", 2000000],
  ["Eléctricos del Valle", "CTR-2026-004", "900777888-4", 1000000],
];

// nombre, categoría, dependencia, unidad, stock mínimo, despacho mensual, proveedor, costo unitario (COP),
// recibido en el mes, despachado en el mes, conteo físico (null = aún sin contar)
const PRODUCTOS = [
  // Aseo
  ["Detergente industrial 5 L", "Limpieza", "Aseo", "garrafa", 5, 8, "Aseo Profesional S.A.S.", 65000, 20, 14, 4],
  ["Escoba industrial", "Herramientas", "Aseo", "unidad", 4, 5, "Aseo Profesional S.A.S.", 18000, 15, 10, 5],
  ["Bolsas de basura x 100", "Desechables", "Aseo", "paquete", 10, 12, "Aseo Profesional S.A.S.", 12000, 30, 35, null],
  // Dirección Técnica
  ['Tubo PVC 1/2" x 6 m', "Tuberías", "Dirección Técnica", "tubo", 20, 30, "Ferretería Central", 18000, 60, 45, 15],
  ['Válvula de paso 1/2"', "Válvulas", "Dirección Técnica", "unidad", 5, 8, "Ferretería Central", 35000, 12, 9, 5],
  ["Pote de pintura industrial", "Pintura", "Dirección Técnica", "pote", 5, 8, "Pinturas Andina", 400000, 12, 14, null],
  ["Cinta de demarcación", "Señalización", "Dirección Técnica", "rollo", 4, 4, "Ferretería Central", 9000, 10, 6, 4],
  // Mantenimiento Eléctrico
  ["Cable eléctrico 12 AWG (rollo 100 m)", "Cableado", "Mantenimiento Eléctrico", "rollo", 3, 4, "Eléctricos del Valle", 280000, 8, 15, null],
  ["Breaker 2x20 A", "Protección", "Mantenimiento Eléctrico", "unidad", 6, 6, "Eléctricos del Valle", 22000, 20, 12, 8],
  ["Cinta aislante", "Aislamiento", "Mantenimiento Eléctrico", "rollo", 10, 10, "Eléctricos del Valle", 4500, 25, 14, 11],
];

/** Inserta dependencias, cuadrillas, catálogos, productos y precios pactados en una sola transacción. */
async function cargarCatalogos(db) {
  const dependencias = new Map();
  for (const nombre of DEPENDENCIAS) {
    const fila = await una(db, "INSERT INTO dependencias (nombre) VALUES ($1) RETURNING id", [nombre]);
    dependencias.set(nombre, fila.id);
  }
  for (const [nombre, dependencia] of CUADRILLAS) {
    await db.query("INSERT INTO cuadrillas (nombre, dependencia_id) VALUES ($1, $2)", [
      nombre,
      dependencias.get(dependencia),
    ]);
  }

  const categorias = new Map();
  for (const fila of PRODUCTOS) {
    const nombre = fila[1];
    if (!categorias.has(nombre)) {
      const creada = await una(db, "INSERT INTO categorias (nombre) VALUES ($1) RETURNING id", [nombre]);
      categorias.set(nombre, creada.id);
    }
  }

  const proveedores = new Map();
  for (const [nombre, contrato, nit, minimo] of PROVEEDORES) {
    const fila = await una(
      db,
      `INSERT INTO proveedores (nombre, nit, contrato_ref, monto_minimo_pedido)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [nombre, nit, contrato, minimo],
    );
    proveedores.set(nombre, fila.id);
  }

  const productos = [];
  for (const fila of PRODUCTOS) {
    const [nombre, categoria, dependencia, unidad, minimo, mensual, proveedor, costo] = fila;
    const creado = await una(
      db,
      `INSERT INTO productos (nombre, categoria_id, unidad, stock_minimo, despacho_mensual, dependencia_id, proveedor_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [nombre, categorias.get(categoria), unidad, minimo, mensual, dependencias.get(dependencia), proveedores.get(proveedor)],
    );
    await db.query(
      "INSERT INTO precios_proveedor (producto_id, proveedor_id, costo_unitario) VALUES ($1, $2, $3)",
      [creado.id, proveedores.get(proveedor), costo],
    );
    productos.push({ id: creado.id, dependencia_id: dependencias.get(dependencia), proveedor, fila });
  }
  return { productos, proveedores };
}

async function cargarEjemplo() {
  await migrar();
  if (await una(pool, "SELECT id FROM categorias LIMIT 1")) {
    console.log("La base ya tiene datos; no se carga el ejemplo.");
    return;
  }

  const periodo = periodoActual();
  const primerDia = `${periodo}-01`;
  const { productos, proveedores } = await transaccion((db) => cargarCatalogos(db));

  // Entradas del mes: una factura por proveedor, registrada con las reglas de la API.
  const porProveedor = new Map();
  for (const p of productos) {
    if (!porProveedor.has(p.proveedor)) porProveedor.set(p.proveedor, []);
    porProveedor.get(p.proveedor).push({
      producto_id: p.id,
      dependencia_id: p.dependencia_id,
      cantidad: p.fila[8],
      costo_unitario: p.fila[7],
    });
  }
  let numero = 0;
  for (const [proveedor, lineas] of porProveedor) {
    numero += 1;
    await registrarFactura(
      validar(FacturaIn, {
        numero_factura: `FE-EJEMPLO-${String(numero).padStart(3, "0")}`,
        proveedor_id: proveedores.get(proveedor),
        fecha: primerDia,
        lineas,
      }),
    );
  }

  // Salidas del mes. Lo que supera el stock facturado queda en negativo (confirmado a propósito).
  for (const p of productos) {
    const [, , , , , , , , recibido, despachado] = p.fila;
    await registrarDespacho(
      validar(DespachoIn, {
        dependencia_id: p.dependencia_id,
        producto_id: p.id,
        cantidad: despachado,
        fecha: primerDia,
        confirmar_negativo: despachado > recibido,
        nota: "Despacho de ejemplo",
      }),
    );
  }

  // Conteo físico del mes, solo para los productos ya contados.
  await transaccion(async (db) => {
    const conteo = await una(db, "INSERT INTO conteos (periodo) VALUES ($1) RETURNING id", [periodo]);
    for (const p of productos) {
      const conteoFisico = p.fila[10];
      if (conteoFisico !== null) {
        await db.query(
          "INSERT INTO conteo_detalles (conteo_id, producto_id, cantidad_fisica) VALUES ($1, $2, $3)",
          [conteo.id, p.id, conteoFisico],
        );
      }
    }
  });

  console.log(`Ejemplo cargado: ${productos.length} productos, ${DEPENDENCIAS.length} dependencias.`);
}

try {
  await cargarEjemplo();
} catch (error) {
  console.error("No se pudo cargar el ejemplo:", error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
