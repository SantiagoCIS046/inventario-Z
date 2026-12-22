import { Router } from "express";
import { filas, pool } from "../db/pool.js";
import { DespachoIn, validar } from "../esquemas.js";
import { registrarDespacho } from "../servicios/operaciones.js";
import { limitesPeriodo } from "../servicios/periodos.js";
import { enteroQuery } from "../util/parametros.js";

export default function rutasDespachos() {
  const r = Router();

  r.get("/despachos", async (req, res) => {
    const dependencia = enteroQuery(req.query.dependencia_id, "dependencia_id");
    const limite = enteroQuery(req.query.limite, "limite") ?? 200;
    const condiciones = [];
    const valores = [];
    if (dependencia !== null) {
      valores.push(dependencia);
      condiciones.push(`d.dependencia_id = $${valores.length}`);
    }
    if (req.query.mes !== undefined) {
      const { inicio, fin } = limitesPeriodo(String(req.query.mes));
      valores.push(inicio, fin);
      condiciones.push(`d.fecha >= $${valores.length - 1} AND d.fecha < $${valores.length}`);
    }
    const where = condiciones.length ? `WHERE ${condiciones.join(" AND ")}` : "";
    valores.push(limite);
    res.json(
      await filas(
        pool,
        `SELECT d.id, d.fecha, dep.nombre AS dependencia, p.nombre AS producto, d.cantidad,
                d.cantidad_negativa, d.es_negativo, d.costo_unitario, d.costo_total, d.nota
           FROM despachos_diarios d
           JOIN dependencias dep ON dep.id = d.dependencia_id
           JOIN productos p ON p.id = d.producto_id
           ${where}
          ORDER BY d.fecha DESC, d.id DESC
          LIMIT $${valores.length}`,
        valores,
      ),
    );
  });

  /** Registra la entrega diaria. Sin confirmar negativo no puede superar el stock facturado. */
  r.post("/despachos", async (req, res) => {
    const datos = validar(DespachoIn, req.body);
    res.status(201).json(await registrarDespacho(datos));
  });

  return r;
}
