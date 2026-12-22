import { Router } from "express";
import { filas, pool } from "../db/pool.js";
import { referenciaCosto } from "../servicios/stock.js";
import { cantidad } from "../util/numeros.js";

export default function rutasStock() {
  const r = Router();

  /** Stock en vivo. stock_teorico = stock facturado - negativos (material sin factura). */
  r.get("/stock", async (req, res) => {
    const productos = await filas(
      pool,
      `SELECT p.id, p.nombre, p.unidad, p.stock_facturado, p.cantidad_negativos, p.costo_promedio, p.stock_minimo,
              d.nombre AS dependencia, c.nombre AS categoria
         FROM productos p
         JOIN dependencias d ON d.id = p.dependencia_id
         JOIN categorias c ON c.id = p.categoria_id
        ORDER BY p.nombre`,
    );
    res.json(
      productos.map((p) => ({
        producto_id: p.id,
        nombre: p.nombre,
        dependencia: p.dependencia,
        categoria: p.categoria,
        unidad: p.unidad,
        stock_facturado: p.stock_facturado,
        cantidad_negativos: p.cantidad_negativos,
        stock_teorico: cantidad(p.stock_facturado - p.cantidad_negativos),
        costo_promedio: p.costo_promedio,
        stock_minimo: p.stock_minimo,
        bajo_minimo: p.stock_facturado <= p.stock_minimo,
      })),
    );
  });

  /** Productos en o bajo el mínimo, con cantidad sugerida y proveedor principal. */
  r.get("/reposicion", async (req, res) => {
    const productos = await filas(
      pool,
      `SELECT p.id, p.nombre, p.unidad, p.stock_facturado, p.cantidad_negativos, p.stock_minimo,
              p.despacho_mensual, p.proveedor_id, p.costo_promedio, d.nombre AS dependencia,
              pr.nombre AS proveedor
         FROM productos p
         JOIN dependencias d ON d.id = p.dependencia_id
         LEFT JOIN proveedores pr ON pr.id = p.proveedor_id
        ORDER BY p.nombre`,
    );
    const resultado = [];
    for (const p of productos) {
      if (p.stock_facturado > p.stock_minimo && p.cantidad_negativos === 0) continue;
      const sugerida = cantidad(Math.max(p.despacho_mensual + p.stock_minimo - p.stock_facturado, 0) + p.cantidad_negativos);
      const costo = await referenciaCosto(pool, p);
      resultado.push({
        producto_id: p.id,
        nombre: p.nombre,
        dependencia: p.dependencia,
        unidad: p.unidad,
        stock_facturado: p.stock_facturado,
        cantidad_negativos: p.cantidad_negativos,
        stock_minimo: p.stock_minimo,
        cantidad_sugerida: sugerida,
        proveedor: p.proveedor ?? null,
        costo_unitario: costo,
        costo_estimado: costo != null ? Math.round(costo * sugerida * 100) / 100 : null,
      });
    }
    res.json(resultado);
  });

  return r;
}
