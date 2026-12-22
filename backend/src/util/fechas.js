// Fechas en hora local del servidor (igual que date.today() y datetime.now() antes).

const dos = (n) => String(n).padStart(2, "0");

export function fechaISO(fecha = new Date()) {
  return `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())}`;
}

export const hoyISO = () => fechaISO(new Date());

export const periodoActual = () => hoyISO().slice(0, 7);
