// Errores de la API: cada uno responde { "detail": ... } con su código HTTP, como FastAPI.

export class ErrorApi extends Error {
  constructor(status, detail) {
    super(typeof detail === "string" ? detail : "Datos no válidos");
    this.status = status;
    this.detail = detail;
  }
}

export const fallo = (status, detail) => new ErrorApi(status, detail);

export const MSG_INTEGRIDAD =
  "Conflicto con los datos existentes: el nombre ya existe o el registro está relacionado con otros";

/** Middleware final: traduce cualquier error a una respuesta JSON. */
export function manejarError(error, req, res, next) {
  if (res.headersSent) return next(error);
  if (error instanceof ErrorApi) {
    return res.status(error.status).json({ detail: error.detail });
  }
  if (error?.type === "entity.parse.failed") {
    return res.status(422).json({ detail: "El cuerpo de la petición no es JSON válido" });
  }
  if (error?.code === "LIMIT_FILE_SIZE") {
    return res.status(413).json({ detail: "El PDF supera 20 MB" });
  }
  // Clase 23 de PostgreSQL: violación de unicidad, llave foránea, CHECK o NOT NULL.
  if (typeof error?.code === "string" && error.code.startsWith("23")) {
    return res.status(409).json({ detail: MSG_INTEGRIDAD });
  }
  console.error(error);
  return res.status(500).json({ detail: "Error interno del servidor" });
}
