// Redondeo con las mismas reglas que el servicio anterior (ROUND_HALF_UP de Python):
// cantidades con 3 decimales (NUMERIC(14,3)) y dinero con 2 (NUMERIC(14,2)).

/** Redondea "half up" (los .5 se alejan de cero). El epsilon evita errores de coma flotante. */
export function redondear(valor, decimales) {
  const factor = 10 ** decimales;
  const signo = valor < 0 ? -1 : 1;
  return (signo * Math.floor(Math.abs(valor) * factor + 0.5 + 1e-9)) / factor;
}

export const cantidad = (valor) => redondear(valor, 3);
export const dinero = (valor) => redondear(valor, 2);
