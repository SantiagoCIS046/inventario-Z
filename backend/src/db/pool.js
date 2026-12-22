import pg from "pg";
import { config } from "../config.js";

// Tipos de PostgreSQL -> JavaScript. Se hace aquí una sola vez para todo el proceso.
// NUMERIC (1700): número, igual que los Decimal que salían como float en la API anterior.
pg.types.setTypeParser(1700, (valor) => Number(valor));
// DATE (1082): texto AAAA-MM-DD, sin desfase de zona horaria.
pg.types.setTypeParser(1082, (valor) => valor);
// TIMESTAMP sin zona (1114): texto ISO, como datetime naive de la API anterior.
pg.types.setTypeParser(1114, (valor) => valor.replace(" ", "T"));

export const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 10 });

/** Filas de una consulta. `db` puede ser el pool o un cliente de una transacción. */
export async function filas(db, texto, valores = []) {
  return (await db.query(texto, valores)).rows;
}

/** Primera fila o null. */
export async function una(db, texto, valores = []) {
  return (await db.query(texto, valores)).rows[0] ?? null;
}

/**
 * Ejecuta `operacion(cliente)` dentro de BEGIN/COMMIT. Si algo falla, ROLLBACK de todo el bloque.
 * Equivale al `transaccion(db)` del servicio anterior.
 */
export async function transaccion(operacion) {
  const cliente = await pool.connect();
  try {
    await cliente.query("BEGIN");
    const resultado = await operacion(cliente);
    await cliente.query("COMMIT");
    return resultado;
  } catch (error) {
    await cliente.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    cliente.release();
  }
}
