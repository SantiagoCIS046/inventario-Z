export const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

async function request(method, ruta, cuerpo) {
  const respuesta = await fetch(`${API_URL}${ruta}`, {
    method,
    headers: cuerpo ? { "Content-Type": "application/json" } : undefined,
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });

  if (!respuesta.ok) {
    let mensaje = `Error ${respuesta.status}`;
    try {
      const datos = await respuesta.json();
      if (typeof datos.detail === "string") mensaje = datos.detail;
    } catch {
      // la respuesta no es JSON; se deja el mensaje genérico
    }
    throw new Error(mensaje);
  }

  if (respuesta.status === 204) return null;
  return respuesta.json();
}

export const api = {
  get: (ruta) => request("GET", ruta),
  post: (ruta, cuerpo) => request("POST", ruta, cuerpo),
  put: (ruta, cuerpo) => request("PUT", ruta, cuerpo),
  del: (ruta) => request("DELETE", ruta),
};

export function formatearNumero(valor) {
  if (valor === null || valor === undefined || valor === "") return "";
  return Number(valor).toLocaleString("es-CO", { maximumFractionDigits: 3 });
}

export function formatearMoneda(valor) {
  if (valor === null || valor === undefined) return "—";
  return Number(valor).toLocaleString("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 });
}

export function formatearFecha(valor) {
  return new Date(valor).toLocaleString("es-CO", { dateStyle: "short", timeStyle: "short" });
}
