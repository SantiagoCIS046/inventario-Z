import { crearApp } from "./app.js";
import { config } from "./config.js";
import { migrar } from "./db/migrar.js";
import { pool } from "./db/pool.js";
import { extraerPaginas } from "./servicios/extraccion.js";

try {
  await migrar();
} catch (error) {
  console.error(error.message);
  console.error("Revise DATABASE_URL y que PostgreSQL esté encendido.");
  await pool.end();
  process.exit(1);
}

const app = crearApp({ extraerPaginas });
const servidor = app.listen(config.port, config.host, () => {
  console.log(`API de inventario en http://${config.host}:${config.port}`);
});

function apagar() {
  servidor.close(() => pool.end().then(() => process.exit(0)));
}
process.on("SIGINT", apagar);
process.on("SIGTERM", apagar);
