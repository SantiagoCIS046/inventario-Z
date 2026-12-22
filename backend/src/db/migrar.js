import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pool } from "./pool.js";

const CARPETA = path.join(path.dirname(fileURLToPath(import.meta.url)), "migraciones");

/**
 * Aplica, en orden, los archivos SQL de src/db/migraciones que aún no estén registrados
 * en la tabla schema_migrations. Cada archivo corre dentro de su propia transacción.
 */
export async function migrar(db = pool) {
  await db.query(
    "CREATE TABLE IF NOT EXISTS schema_migrations (" +
      "nombre VARCHAR(200) PRIMARY KEY, aplicada TIMESTAMP NOT NULL DEFAULT now())",
  );
  const aplicadas = new Set(
    (await db.query("SELECT nombre FROM schema_migrations")).rows.map((fila) => fila.nombre),
  );
  const archivos = (await readdir(CARPETA)).filter((nombre) => nombre.endsWith(".sql")).sort();

  for (const nombre of archivos) {
    if (aplicadas.has(nombre)) continue;
    const sql = await readFile(path.join(CARPETA, nombre), "utf8");
    const cliente = await db.connect();
    try {
      await cliente.query("BEGIN");
      await cliente.query(sql);
      await cliente.query("INSERT INTO schema_migrations (nombre) VALUES ($1)", [nombre]);
      await cliente.query("COMMIT");
      console.log(`Migración aplicada: ${nombre}`);
    } catch (error) {
      await cliente.query("ROLLBACK").catch(() => {});
      throw new Error(`No se pudo aplicar la migración ${nombre}: ${error.message}`);
    } finally {
      cliente.release();
    }
  }
}
