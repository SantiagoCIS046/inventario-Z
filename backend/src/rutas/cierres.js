import { Router } from "express";
import { filas, pool } from "../db/pool.js";
import { cerrarPeriodo } from "../servicios/operaciones.js";
import { libroDelPeriodo } from "../servicios/excel.js";
import { limitesPeriodo } from "../servicios/periodos.js";

const TIPO_EXCEL = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export default function rutasCierres() {
  const r = Router();

  r.get("/cierres", async (req, res) => {
    res.json(
      await filas(
        pool,
        `SELECT id, mes_periodo AS periodo, fecha_cierre, valor_total_bodega, total_negativos, valor_negativos
           FROM cierres_mensuales ORDER BY mes_periodo DESC`,
      ),
    );
  });

  /**
   * Descarga el cierre del mes en Excel.
   * Si el mes ya se cerró entrega la fotografía guardada; si sigue abierto, el estado al momento.
   */
  r.get("/cierres/:periodo/excel", async (req, res) => {
    const periodo = req.params.periodo;
    limitesPeriodo(periodo); // valida el formato AAAA-MM
    const contenido = await libroDelPeriodo(pool, periodo);
    res.type(TIPO_EXCEL);
    res.set("Content-Disposition", `attachment; filename="conciliacion-${periodo}.xlsx"`);
    res.send(contenido);
  });

  /** Guarda la fotografía oficial del mes. Después no se admiten movimientos con fecha de ese mes. */
  r.post("/cierres/:periodo", async (req, res) => {
    const cierre = await cerrarPeriodo(req.params.periodo);
    res.status(201).json({
      periodo: cierre.mes_periodo,
      fecha_cierre: cierre.fecha_cierre,
      valor_total_bodega: cierre.valor_total_bodega,
    });
  });

  return r;
}
