import { una } from "../db/pool.js";
import { fallo } from "../util/errores.js";

export const COLUMNAS_PRODUCTO =
  "id, nombre, categoria_id, unidad, stock_minimo, despacho_mensual, dependencia_id, " +
  "proveedor_id, stock_facturado, cantidad_negativos, costo_promedio";

export const COLUMNAS_PROVEEDOR =
  "id, nombre, nit, contacto, telefono, contrato_ref, monto_minimo_pedido";

/** Revisa que categoría, dependencia y proveedor del producto existan. */
export async function validarProducto(db, datos) {
  if (!(await una(db, "SELECT id FROM categorias WHERE id = $1", [datos.categoria_id]))) {
    throw fallo(400, "La categoría no existe");
  }
  if (!(await una(db, "SELECT id FROM dependencias WHERE id = $1", [datos.dependencia_id]))) {
    throw fallo(400, "La dependencia no existe");
  }
  if (datos.proveedor_id != null && !(await una(db, "SELECT id FROM proveedores WHERE id = $1", [datos.proveedor_id]))) {
    throw fallo(400, "El proveedor no existe");
  }
}
