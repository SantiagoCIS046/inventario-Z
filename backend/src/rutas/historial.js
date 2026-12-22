import { Router } from "express";
import { filas, pool } from "../db/pool.js";
import { enteroQuery } from "../util/parametros.js";

/**
 * Todas las entradas, salidas y ajustes en orden cronológico inverso.
 * Sirve para identificar a qué dependencia salió un material o de qué factura viene una entrada.
 */
export default function rutasHistorial() {
  const r = Router();

  r.get("/historial", async (req, res) => {
    const producto = enteroQuery(req.query.producto_id, "producto_id");
    const limite = enteroQuery(req.query.limite, "limite") ?? 200;
    const filtro = (columna) => (producto === null ? "" : `WHERE ${columna} = $1`);
    const valores = producto === null ? [limite] : [producto, limite];
    const limit = producto === null ? "$1" : "$2";

    const entradas = await filas(
      pool,
      `SELECT f.id, f.fecha, p.nombre AS producto, f.cantidad, f.numero_factura, pr.nombre AS proveedor,
              f.negativos_cruzados, dep.nombre AS dependencia
         FROM facturas_entrada f
         JOIN productos p ON p.id = f.producto_id
         JOIN proveedores pr ON pr.id = f.proveedor_id
         JOIN dependencias dep ON dep.id = f.dependencia_id
         ${filtro("f.producto_id")}
        ORDER BY f.fecha DESC, f.id DESC LIMIT ${limit}`,
      valores,
    );
    const salidas = await filas(
      pool,
      `SELECT d.id, d.fecha, p.nombre AS producto, d.cantidad, d.nota, d.es_negativo, dep.nombre AS dependencia
         FROM despachos_diarios d
         JOIN productos p ON p.id = d.producto_id
         JOIN dependencias dep ON dep.id = d.dependencia_id
         ${filtro("d.producto_id")}
        ORDER BY d.fecha DESC, d.id DESC LIMIT ${limit}`,
      valores,
    );
    const ajustes = await filas(
      pool,
      `SELECT a.id, a.fecha, p.nombre AS producto, a.cantidad, a.motivo, dep.nombre AS dependencia
         FROM ajustes a
         JOIN productos p ON p.id = a.producto_id
         JOIN dependencias dep ON dep.id = p.dependencia_id
         ${filtro("a.producto_id")}
        ORDER BY a.fecha DESC, a.id DESC LIMIT ${limit}`,
      valores,
    );

    const eventos = [
      ...entradas.map((f) => ({
        orden: [f.fecha, f.id, 0],
        evento: {
          tipo: "entrada",
          fecha: f.fecha,
          producto: f.producto,
          cantidad: f.cantidad,
          detalle: `Factura ${f.numero_factura} · ${f.proveedor}`,
          negativos_cruzados: f.negativos_cruzados,
          dependencia: f.dependencia,
        },
      })),
      ...salidas.map((d) => ({
        orden: [d.fecha, d.id, 1],
        evento: {
          tipo: "salida",
          fecha: d.fecha,
          producto: d.producto,
          cantidad: -d.cantidad,
          detalle: d.nota || "Despacho diario",
          negativos_cruzados: null,
          dependencia: d.dependencia,
          es_negativo: d.es_negativo,
        },
      })),
      ...ajustes.map((a) => ({
        orden: [a.fecha, a.id, 2],
        evento: {
          tipo: "ajuste",
          fecha: a.fecha,
          producto: a.producto,
          cantidad: a.cantidad,
          detalle: a.motivo,
          negativos_cruzados: null,
          dependencia: a.dependencia,
        },
      })),
    ];
    eventos.sort((x, y) => compararDesc(x.orden, y.orden));
    res.json(eventos.slice(0, limite).map((e) => e.evento));
  });

  return r;
}

/** Orden descendente por (fecha, id, tipo). Las fechas AAAA-MM-DD se comparan como texto. */
function compararDesc(a, b) {
  for (let i = 0; i < 3; i++) {
    if (a[i] === b[i]) continue;
    return a[i] < b[i] ? 1 : -1;
  }
  return 0;
}
