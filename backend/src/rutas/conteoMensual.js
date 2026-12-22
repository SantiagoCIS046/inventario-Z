import { Router } from "express";
import { pool, transaccion, una } from "../db/pool.js";
import { ConteoMensualIn, validar } from "../esquemas.js";
import { limitesPeriodo, periodoCerrado } from "../servicios/periodos.js";
import { fallo } from "../util/errores.js";
import { idRuta } from "../util/parametros.js";

export default function rutasConteoMensual() {
  const r = Router();

  /** Guarda el conteo físico de un producto para el mes. Se puede corregir hasta el cierre. */
  r.put("/conteos/mensual/:periodo/:producto_id", async (req, res) => {
    // Orden como en FastAPI: primero el formato de la petición (422), luego las reglas de negocio.
    const productoId = idRuta(req.params.producto_id, "producto_id");
    const datos = validar(ConteoMensualIn, req.body);
    const periodo = req.params.periodo;
    limitesPeriodo(periodo);
    if (await periodoCerrado(pool, periodo)) {
      throw fallo(409, `El periodo ${periodo} ya está cerrado`);
    }
    if (!(await una(pool, "SELECT id FROM productos WHERE id = $1", [productoId]))) {
      throw fallo(400, "El producto no existe");
    }
    await transaccion(async (db) => {
      const conteo = await una(
        db,
        "INSERT INTO conteos (periodo) VALUES ($1) ON CONFLICT (periodo) DO UPDATE SET periodo = EXCLUDED.periodo RETURNING id",
        [periodo],
      );
      await db.query(
        `INSERT INTO conteo_detalles (conteo_id, producto_id, cantidad_fisica) VALUES ($1, $2, $3)
         ON CONFLICT (conteo_id, producto_id) DO UPDATE SET cantidad_fisica = EXCLUDED.cantidad_fisica`,
        [conteo.id, productoId, datos.cantidad_fisica],
      );
    });
    res.json({ periodo, producto_id: productoId, cantidad_fisica: datos.cantidad_fisica });
  });

  return r;
}
