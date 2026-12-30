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

// Envío de formularios con archivo (multipart). Si se pasa `onProgreso`, informa el avance de subida (0-100).
export async function enviarFormulario(ruta, formulario, onProgreso) {
  if (!onProgreso) {
    const respuesta = await fetch(`${API_URL}${ruta}`, { method: "POST", body: formulario });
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
    return respuesta.json();
  }

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_URL}${ruta}`);
    xhr.upload.onprogress = (evento) => {
      if (evento.lengthComputable && evento.total > 0) {
        onProgreso(Math.round((evento.loaded / evento.total) * 100));
      }
    };
    xhr.onload = () => {
      let datos = null;
      try {
        datos = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        // la respuesta no es JSON
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgreso(100);
        resolve(datos);
      } else {
        const mensaje = typeof datos?.detail === "string" ? datos.detail : `Error ${xhr.status}`;
        reject(new Error(mensaje));
      }
    };
    xhr.onerror = () => reject(new Error("Failed to fetch"));
    xhr.send(formulario);
  });
}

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

// Periodo actual en formato AAAA-MM, el mismo que usa el backend.
export function periodoActual() {
  const hoy = new Date();
  return `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}`;
}

// "2026-12" -> "DIC 2026", como se muestra en el encabezado.
export function formatearPeriodo(periodo) {
  const [anio, mes] = periodo.split("-").map(Number);
  const nombre = new Date(anio, mes - 1, 1).toLocaleString("es-CO", { month: "short" });
  return `${nombre.replace(".", "").toUpperCase()} ${anio}`;
}

// Descarga un archivo que genera la API (por ejemplo el cierre mensual en Excel).
export async function descargarDeApi(ruta, nombre) {
  const respuesta = await fetch(`${API_URL}${ruta}`);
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
  const url = URL.createObjectURL(await respuesta.blob());
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = nombre;
  enlace.click();
  URL.revokeObjectURL(url);
}

// Descarga una tabla como CSV con separador ";" para que Excel en español la abra en columnas.
export function descargarCsv(nombre, cabeceras, filas) {
  const celda = (valor) => `"${String(valor ?? "").replaceAll('"', '""')}"`;
  const contenido = [cabeceras, ...filas].map((fila) => fila.map(celda).join(";")).join("\n");
  const url = URL.createObjectURL(new Blob(["﻿" + contenido], { type: "text/csv;charset=utf-8" }));
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = nombre;
  enlace.click();
  URL.revokeObjectURL(url);
}
