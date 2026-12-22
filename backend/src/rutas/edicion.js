import { Router } from "express";
import { pool, transaccion, una } from "../db/pool.js";
import { CategoriaIn, CuadrillaIn, DependenciaIn, ProductoIn, ProveedorIn, validar } from "../esquemas.js";
import { COLUMNAS_PRODUCTO, COLUMNAS_PROVEEDOR, validarProducto } from "../servicios/catalogos.js";
import { ErrorApi, fallo } from "../util/errores.js";
import { idRuta } from "../util/parametros.js";

const MSG_NOMBRE_REPETIDO = "Ya existe un registro con ese nombre";
const MSG_EN_USO =
  "No se puede eliminar: está relacionado con otros registros (productos, facturas, despachos, pedidos o conteos)";

/** Si la operación viola una restricción de la base de datos, responde 409 con `mensaje`. */
async function conRestriccion(mensaje, operacion) {
  try {
    return await operacion();
  } catch (error) {
    if (error instanceof ErrorApi) throw error;
    if (typeof error?.code === "string" && error.code.startsWith("23")) throw fallo(409, mensaje);
    throw error;
  }
}

/** Busca el registro o responde 404 con el texto de la entidad (p. ej. "La categoría no existe"). */
async function obtener(tabla, id, nombre) {
  const fila = await una(pool, `SELECT id FROM ${tabla} WHERE id = $1`, [id]);
  if (!fila) throw fallo(404, `${nombre} no existe`);
  return fila;
}

/** Arma "SET a = $2, b = $3 ..." con los campos de `datos`, en el orden dado. */
function asignaciones(campos, datos) {
  const sql = campos.map((campo, i) => `${campo} = $${i + 2}`).join(", ");
  return { sql, valores: campos.map((campo) => datos[campo] ?? null) };
}

const CAMPOS_CATEGORIA = ["nombre"];
const CAMPOS_PROVEEDOR = ["nombre", "nit", "contacto", "telefono", "contrato_ref", "monto_minimo_pedido"];
const CAMPOS_PRODUCTO = ["nombre", "categoria_id", "unidad", "stock_minimo", "despacho_mensual", "dependencia_id", "proveedor_id"];
const CAMPOS_DEPENDENCIA = ["nombre", "descripcion"];
const CAMPOS_CUADRILLA = ["nombre", "dependencia_id"];

/** Edición y borrado de catálogos. Cada cambio pasa por las mismas reglas de integridad. */
export default function rutasEdicion() {
  const r = Router();

  // Categorías
  r.put("/categorias/:id", async (req, res) => {
    const id = idRuta(req.params.id);
    await obtener("categorias", id, "La categoría");
    const d = validar(CategoriaIn, req.body);
    const { sql, valores } = asignaciones(CAMPOS_CATEGORIA, d);
    const fila = await conRestriccion(MSG_NOMBRE_REPETIDO, () =>
      una(pool, `UPDATE categorias SET ${sql} WHERE id = $1 RETURNING id, nombre`, [id, ...valores]),
    );
    res.json(fila);
  });

  r.delete("/categorias/:id", async (req, res) => {
    const id = idRuta(req.params.id);
    await obtener("categorias", id, "La categoría");
    await conRestriccion(MSG_EN_USO, () => pool.query("DELETE FROM categorias WHERE id = $1", [id]));
    res.status(204).end();
  });

  // Proveedores
  r.put("/proveedores/:id", async (req, res) => {
    const id = idRuta(req.params.id);
    await obtener("proveedores", id, "El proveedor");
    const d = validar(ProveedorIn, req.body);
    const { sql, valores } = asignaciones(CAMPOS_PROVEEDOR, { ...d, monto_minimo_pedido: d.monto_minimo_pedido });
    const fila = await conRestriccion(MSG_NOMBRE_REPETIDO, () =>
      una(pool, `UPDATE proveedores SET ${sql} WHERE id = $1 RETURNING ${COLUMNAS_PROVEEDOR}`, [id, ...valores]),
    );
    res.json(fila);
  });

  r.delete("/proveedores/:id", async (req, res) => {
    const id = idRuta(req.params.id);
    await obtener("proveedores", id, "El proveedor");
    await conRestriccion(MSG_EN_USO, () => pool.query("DELETE FROM proveedores WHERE id = $1", [id]));
    res.status(204).end();
  });

  // Productos
  r.put("/productos/:id", async (req, res) => {
    const id = idRuta(req.params.id);
    const actual = await una(
      pool,
      "SELECT dependencia_id, stock_facturado, cantidad_negativos FROM productos WHERE id = $1",
      [id],
    );
    if (!actual) throw fallo(404, "El producto no existe");
    const d = validar(ProductoIn, req.body);
    await validarProducto(pool, d);
    if (d.dependencia_id !== actual.dependencia_id && (actual.stock_facturado !== 0 || actual.cantidad_negativos !== 0)) {
      throw fallo(409, "No se puede cambiar la dependencia de un producto con stock o negativos pendientes");
    }
    const { sql, valores } = asignaciones(CAMPOS_PRODUCTO, d);
    const fila = await conRestriccion(MSG_EN_USO, () =>
      una(pool, `UPDATE productos SET ${sql} WHERE id = $1 RETURNING ${COLUMNAS_PRODUCTO}`, [id, ...valores]),
    );
    res.json(fila);
  });

  r.delete("/productos/:id", async (req, res) => {
    const id = idRuta(req.params.id);
    await obtener("productos", id, "El producto");
    await conRestriccion(MSG_EN_USO, () =>
      transaccion(async (cliente) => {
        // Los precios pactados del producto son parte de él (cascada en el ORM anterior).
        await cliente.query("DELETE FROM precios_proveedor WHERE producto_id = $1", [id]);
        await cliente.query("DELETE FROM productos WHERE id = $1", [id]);
      }),
    );
    res.status(204).end();
  });

  // Precios
  r.delete("/precios/:id", async (req, res) => {
    const id = idRuta(req.params.id);
    await obtener("precios_proveedor", id, "El precio");
    await conRestriccion(MSG_EN_USO, () => pool.query("DELETE FROM precios_proveedor WHERE id = $1", [id]));
    res.status(204).end();
  });

  // Dependencias
  r.put("/dependencias/:id", async (req, res) => {
    const id = idRuta(req.params.id);
    await obtener("dependencias", id, "La dependencia");
    const d = validar(DependenciaIn, req.body);
    const { sql, valores } = asignaciones(CAMPOS_DEPENDENCIA, d);
    const fila = await conRestriccion(MSG_NOMBRE_REPETIDO, () =>
      una(pool, `UPDATE dependencias SET ${sql} WHERE id = $1 RETURNING id, nombre, descripcion`, [id, ...valores]),
    );
    res.json(fila);
  });

  r.delete("/dependencias/:id", async (req, res) => {
    const id = idRuta(req.params.id);
    await obtener("dependencias", id, "La dependencia");
    await conRestriccion(MSG_EN_USO, () => pool.query("DELETE FROM dependencias WHERE id = $1", [id]));
    res.status(204).end();
  });

  // Cuadrillas
  r.put("/cuadrillas/:id", async (req, res) => {
    const id = idRuta(req.params.id);
    await obtener("cuadrillas", id, "La cuadrilla");
    const d = validar(CuadrillaIn, req.body);
    if (d.dependencia_id != null && !(await una(pool, "SELECT id FROM dependencias WHERE id = $1", [d.dependencia_id]))) {
      throw fallo(400, "La dependencia no existe");
    }
    const { sql, valores } = asignaciones(CAMPOS_CUADRILLA, d);
    const fila = await conRestriccion(MSG_NOMBRE_REPETIDO, () =>
      una(pool, `UPDATE cuadrillas SET ${sql} WHERE id = $1 RETURNING id, nombre, dependencia_id`, [id, ...valores]),
    );
    res.json(fila);
  });

  r.delete("/cuadrillas/:id", async (req, res) => {
    const id = idRuta(req.params.id);
    await obtener("cuadrillas", id, "La cuadrilla");
    await conRestriccion(MSG_EN_USO, () => pool.query("DELETE FROM cuadrillas WHERE id = $1", [id]));
    res.status(204).end();
  });

  return r;
}
