import cors from "cors";
import express from "express";
import { config } from "./config.js";
import { crearRutas } from "./rutas/index.js";
import { fallo, manejarError } from "./util/errores.js";

/**
 * Crea la aplicación Express. `extraerPaginas` se puede reemplazar (pruebas);
 * por defecto lee los PDF con el lector de facturas.
 */
export function crearApp({ extraerPaginas } = {}) {
  const app = express();
  app.disable("x-powered-by");
  app.use(cors({ origin: config.corsOrigins }));
  app.use(express.json({ limit: "5mb" }));

  app.get("/health", (req, res) => res.json({ status: "ok" }));
  app.use("/api", crearRutas({ extraerPaginas }));

  app.use((req, res, next) => next(fallo(404, "Not Found")));
  app.use(manejarError);
  return app;
}
