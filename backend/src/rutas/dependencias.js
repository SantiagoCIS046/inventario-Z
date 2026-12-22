import { Router } from "express";
import { filas, pool, una } from "../db/pool.js";
import { CuadrillaIn, DependenciaIn, validar } from "../esquemas.js";
import { limitesPeriodo } from "../servicios/periodos.js";
import { dinero } from "../util/numeros.js";
import { fallo } from "../util/errores.js";
import { idRuta } from "../util/parametros.js";

export default function rutasDependencias() {
  const r = Router();

  r.get("/dependencias", async (req, res) => {
    res.json(await filas(pool, "SELECT id, nombre, descripcion FROM dependencias ORDER BY nombre"));
  });

  r.post("/dependencias", async (req, res) => {
    const d = validar(DependenciaIn, req.body);
    const fila = await una(
      pool,
      "INSERT INTO dependencias (nombre, descripcion) VALUES ($1, $2) RETURNING id, nombre, descripcion",
      [d.nombre, d.descripcion ?? null],
    );
    res.status(201).json(fila);
  });

  /** Consumo de una dependencia por producto: de todo el histórico o de un mes (AAAA-MM). */
  r.get("/dependencias/:id/acumulado", async (req, res) => {
    const id = idRuta(req.params.id, "dependencia_id");
    const dependencia = await una(pool, "SELECT id, nombre FROM dependencias WHERE id = $1", [id]);
    if (!dependencia) throw fallo(404, "La dependencia no existe");

    const valores = [id];
    let filtroFecha = "";
    if (req.query.mes !== undefined) {
      const { inicio, fin } = limitesPeriodo(String(req.query.mes));
      valores.push(inicio, fin);
      filtroFecha = "AND d.fecha >= $2 AND d.fecha < $3";
    }
    const filasConsumo = await filas(
      pool,
      `SELECT d.producto_id, p.nombre,
              SUM(d.cantidad) AS cantidad,
              SUM(d.cantidad_negativa) AS cantidad_negativa,
              SUM(d.costo_total) AS costo_total
         FROM despachos_diarios d
         JOIN productos p ON p.id = d.producto_id
        WHERE d.dependencia_id = $1 ${filtroFecha}
        GROUP BY d.producto_id, p.nombre
        ORDER BY p.nombre`,
      valores,
    );
    const productos = filasConsumo.map((f) => ({
      producto_id: f.producto_id,
      nombre: f.nombre,
      cantidad: f.cantidad ?? 0,
      cantidad_negativa: f.cantidad_negativa ?? 0,
      costo_total: f.costo_total ?? 0,
    }));
    res.json({
      dependencia: dependencia.nombre,
      productos,
      costo_total: dinero(productos.reduce((suma, p) => suma + p.costo_total, 0)),
    });
  });

  r.get("/cuadrillas", async (req, res) => {
    res.json(await filas(pool, "SELECT id, nombre, dependencia_id FROM cuadrillas ORDER BY nombre"));
  });

  r.post("/cuadrillas", async (req, res) => {
    const d = validar(CuadrillaIn, req.body);
    if (d.dependencia_id != null && !(await una(pool, "SELECT id FROM dependencias WHERE id = $1", [d.dependencia_id]))) {
      throw fallo(400, "La dependencia no existe");
    }
    const fila = await una(
      pool,
      "INSERT INTO cuadrillas (nombre, dependencia_id) VALUES ($1, $2) RETURNING id, nombre, dependencia_id",
      [d.nombre, d.dependencia_id ?? null],
    );
    res.status(201).json(fila);
  });

  return r;
}
