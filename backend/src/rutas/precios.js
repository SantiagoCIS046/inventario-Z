import { Router } from "express";
import { filas, pool, una } from "../db/pool.js";
import { PrecioIn, validar } from "../esquemas.js";
import { fallo } from "../util/errores.js";

export default function rutasPrecios() {
  const r = Router();

  r.get("/precios", async (req, res) => {
    res.json(
      await filas(
        pool,
        "SELECT id, producto_id, proveedor_id, costo_unitario FROM precios_proveedor ORDER BY producto_id, id",
      ),
    );
  });

  /** Crea o actualiza el costo unitario de un producto con un proveedor. */
  r.put("/precios", async (req, res) => {
    const d = validar(PrecioIn, req.body);
    if (!(await una(pool, "SELECT id FROM productos WHERE id = $1", [d.producto_id]))) {
      throw fallo(400, "El producto no existe");
    }
    if (!(await una(pool, "SELECT id FROM proveedores WHERE id = $1", [d.proveedor_id]))) {
      throw fallo(400, "El proveedor no existe");
    }
    const fila = await una(
      pool,
      `INSERT INTO precios_proveedor (producto_id, proveedor_id, costo_unitario)
       VALUES ($1, $2, $3)
       ON CONFLICT (producto_id, proveedor_id) DO UPDATE SET costo_unitario = EXCLUDED.costo_unitario
       RETURNING id, producto_id, proveedor_id, costo_unitario`,
      [d.producto_id, d.proveedor_id, d.costo_unitario],
    );
    res.json(fila);
  });

  return r;
}
