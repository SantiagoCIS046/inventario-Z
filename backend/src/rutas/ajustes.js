import { Router } from "express";
import { filas, pool } from "../db/pool.js";
import { AjusteIn, validar } from "../esquemas.js";
import { registrarAjuste } from "../servicios/operaciones.js";

export default function rutasAjustes() {
  const r = Router();

  r.get("/ajustes", async (req, res) => {
    res.json(
      await filas(
        pool,
        `SELECT a.id, a.fecha, p.nombre AS producto, a.cantidad, a.motivo
           FROM ajustes a JOIN productos p ON p.id = a.producto_id
          ORDER BY a.fecha DESC, a.id DESC LIMIT 500`,
      ),
    );
  });

  /** Corrección documentada del stock facturado. No se edita ni se borra después. */
  r.post("/ajustes", async (req, res) => {
    const datos = validar(AjusteIn, req.body);
    res.status(201).json(await registrarAjuste(datos));
  });

  return r;
}
