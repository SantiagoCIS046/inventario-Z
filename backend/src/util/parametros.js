// Lectura de parámetros de ruta y de consulta (?dependencia_id=3) con el mismo 422 que FastAPI.
import { fallo } from "./errores.js";

function entero(valor, ubicacion, nombre) {
  const numero = Number(valor);
  if (!Number.isInteger(numero) || String(valor).trim() === "") {
    throw fallo(422, [{ loc: [ubicacion, nombre], msg: "Debe ser un número entero", type: "int_parsing" }]);
  }
  return numero;
}

/** Identificador de la ruta, p. ej. /api/productos/:id. */
export const idRuta = (valor, nombre = "id") => entero(valor, "path", nombre);

/** Entero opcional de la consulta; null si no viene. */
export function enteroQuery(valor, nombre) {
  if (valor === undefined) return null;
  return entero(valor, "query", nombre);
}
