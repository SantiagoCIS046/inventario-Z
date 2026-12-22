import { Router } from "express";
import { pool, filas, una } from "../db/pool.js";
import { filasCierre, filasPeriodo, resumenFilas } from "../servicios/stock.js";
import { limitesPeriodo } from "../servicios/periodos.js";
import { periodoActual } from "../util/fechas.js";

/** Orden por dependencia y nombre, por código de carácter (como ordenaba Python). */
const comparar = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

export default function rutasInventario() {
  const r = Router();

  /**
   * Tabla de conciliación de un mes (Paso 4).
   * Si el mes está cerrado devuelve la fotografía guardada en el cierre; si no, la calcula en vivo.
   */
  r.get("/inventario", async (req, res) => {
    // Igual que Python (`mes or ...`): un mes vacío significa el mes en curso.
    const periodo = req.query.mes ? String(req.query.mes) : periodoActual();
    limitesPeriodo(periodo);
    const cierre = await una(pool, "SELECT id, fecha_cierre FROM cierres_mensuales WHERE mes_periodo = $1", [periodo]);
    let lista;
    let fechaCierre = null;
    if (cierre) {
      const detalles = await filas(
        pool,
        `SELECT producto_id, nombre, categoria, dependencia, proveedor, unidad, stock_minimo, saldo_inicial,
                recibido, despachado, ajuste, stock_teorico, cantidad_negativos, conteo_fisico, diferencia,
                costo_unitario
           FROM cierre_detalles WHERE cierre_id = $1 ORDER BY id`,
        [cierre.id],
      );
      lista = filasCierre(detalles);
      fechaCierre = cierre.fecha_cierre;
    } else {
      lista = await filasPeriodo(pool, periodo);
    }
    lista.sort((a, b) => comparar(a.dependencia, b.dependencia) || comparar(a.nombre, b.nombre));
    res.json({
      periodo,
      cerrado: cierre !== null,
      fecha_cierre: fechaCierre,
      filas: lista,
      totales: resumenFilas(lista),
    });
  });

  return r;
}
