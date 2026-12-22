// Periodos mensuales (AAAA-MM) y cierres. Las fechas viajan como texto AAAA-MM-DD.
import { una } from "../db/pool.js";
import { fallo } from "../util/errores.js";

const PATRON_PERIODO = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Inicio (incluido) y fin (excluido) de un periodo AAAA-MM. */
export function limitesPeriodo(periodo) {
  if (!PATRON_PERIODO.test(periodo)) {
    throw fallo(400, "El periodo debe tener formato AAAA-MM");
  }
  const [anio, mes] = periodo.split("-").map(Number);
  const dos = (n) => String(n).padStart(2, "0");
  const inicio = `${anio}-${dos(mes)}-01`;
  const fin = mes === 12 ? `${anio + 1}-01-01` : `${anio}-${dos(mes + 1)}-01`;
  return { inicio, fin };
}

export const periodoDe = (fecha) => fecha.slice(0, 7);

export async function periodoCerrado(db, periodo) {
  return (await una(db, "SELECT id FROM cierres_mensuales WHERE mes_periodo = $1", [periodo])) !== null;
}

/** Un movimiento con fecha de un mes cerrado no puede registrarse. */
export async function exigirPeriodoAbierto(db, fecha) {
  const periodo = periodoDe(fecha);
  if (await periodoCerrado(db, periodo)) {
    throw fallo(409, `El periodo ${periodo} ya está cerrado; no se admiten movimientos con esa fecha`);
  }
}
