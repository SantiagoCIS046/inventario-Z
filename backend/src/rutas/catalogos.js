import { Router } from "express";
import { filas, pool, una } from "../db/pool.js";
import { CategoriaIn, ProductoIn, ProveedorIn, validar } from "../esquemas.js";
import { COLUMNAS_PRODUCTO, COLUMNAS_PROVEEDOR, validarProducto } from "../servicios/catalogos.js";
import { enteroQuery } from "../util/parametros.js";

export default function rutasCatalogos() {
  const r = Router();

  r.get("/categorias", async (req, res) => {
    res.json(await filas(pool, "SELECT id, nombre FROM categorias ORDER BY nombre"));
  });

  r.post("/categorias", async (req, res) => {
    const datos = validar(CategoriaIn, req.body);
    const fila = await una(
      pool,
      "INSERT INTO categorias (nombre) VALUES ($1) RETURNING id, nombre",
      [datos.nombre],
    );
    res.status(201).json(fila);
  });

  r.get("/proveedores", async (req, res) => {
    res.json(await filas(pool, `SELECT ${COLUMNAS_PROVEEDOR} FROM proveedores ORDER BY nombre`));
  });

  r.post("/proveedores", async (req, res) => {
    const d = validar(ProveedorIn, req.body);
    const fila = await una(
      pool,
      `INSERT INTO proveedores (nombre, nit, contacto, telefono, contrato_ref, monto_minimo_pedido)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${COLUMNAS_PROVEEDOR}`,
      [d.nombre, d.nit ?? null, d.contacto ?? null, d.telefono ?? null, d.contrato_ref ?? null, d.monto_minimo_pedido],
    );
    res.status(201).json(fila);
  });

  r.get("/productos", async (req, res) => {
    const dependencia = enteroQuery(req.query.dependencia_id, "dependencia_id");
    const condicion = dependencia === null ? "" : "WHERE dependencia_id = $1";
    const valores = dependencia === null ? [] : [dependencia];
    res.json(
      await filas(pool, `SELECT ${COLUMNAS_PRODUCTO} FROM productos ${condicion} ORDER BY nombre`, valores),
    );
  });

  r.post("/productos", async (req, res) => {
    const d = validar(ProductoIn, req.body);
    await validarProducto(pool, d);
    const fila = await una(
      pool,
      `INSERT INTO productos (nombre, categoria_id, unidad, stock_minimo, despacho_mensual, dependencia_id, proveedor_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING ${COLUMNAS_PRODUCTO}`,
      [d.nombre, d.categoria_id, d.unidad, d.stock_minimo, d.despacho_mensual, d.dependencia_id, d.proveedor_id ?? null],
    );
    res.status(201).json(fila);
  });

  return r;
}
