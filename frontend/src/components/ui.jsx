import { AlertCircle, CheckCircle2 } from "lucide-react";

export const claseInput =
  "rounded border border-gray-300 bg-white px-2 py-1.5 text-sm focus:border-azul focus:outline-none";
export const claseBoton =
  "inline-flex items-center gap-1.5 rounded border border-gray-300 bg-white px-3 py-1.5 text-sm hover:bg-gray-50 disabled:opacity-50";
export const clasePrimario =
  "inline-flex items-center gap-1.5 rounded bg-azul px-3 py-1.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50";
export const claseTh =
  "border border-gray-300 bg-cabecera px-2 py-2 text-left text-xs font-semibold uppercase tracking-wide text-gray-700 whitespace-nowrap";
export const claseTd = "border border-gray-200 px-2 py-1.5 text-sm align-middle";
export const claseNum = "text-right tabular-nums";

export function Tarjeta({ titulo, acciones, children, className = "" }) {
  return (
    <section className={`rounded-lg bg-white shadow-sm ring-1 ring-gray-200 ${className}`}>
      {(titulo || acciones) && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 px-4 py-3">
          {titulo && <h2 className="text-sm font-semibold text-gray-800">{titulo}</h2>}
          {acciones && <div className="flex flex-wrap items-center gap-2">{acciones}</div>}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function Mensaje({ tipo = "error", children }) {
  if (!children) return null;
  const estilo = tipo === "error" ? "bg-alerta text-alerta-texto" : "bg-ok text-ok-texto";
  const Icono = tipo === "error" ? AlertCircle : CheckCircle2;
  return (
    <p className={`mb-3 flex items-center gap-2 rounded px-3 py-2 text-sm ${estilo}`}>
      <Icono size={16} />
      {children}
    </p>
  );
}

// Matriz de estados de la especificación. La alerta roja es solo para los sobrantes.
const ESTILOS_ESTADO = {
  NEGATIVO: "bg-amber-100 text-amber-800 font-semibold",
  OK: "bg-ok text-ok-texto",
  SALIDA: "bg-salida text-salida-texto",
  SOBRANTE: "bg-alerta text-alerta-texto font-bold",
  PENDIENTE: "bg-gray-100 text-gray-500",
};

const TEXTO_ESTADO = {
  SOBRANTE: "SOBRANTE (ALERTA)",
  NEGATIVO: "NEGATIVO (SIN FACT.)",
  SALIDA: "SALIDA / FALTANTE",
};

export function BadgeEstado({ estado }) {
  return (
    <span className={`inline-block whitespace-nowrap rounded px-2 py-0.5 text-xs ${ESTILOS_ESTADO[estado] ?? ""}`}>
      {TEXTO_ESTADO[estado] ?? estado}
    </span>
  );
}

export function Campo({ etiqueta, children, className = "" }) {
  return (
    <label className={`flex flex-col gap-1 text-xs font-medium text-gray-600 ${className}`}>
      {etiqueta}
      {children}
    </label>
  );
}

// Nombre del módulo, igual que en la barra de pasos.
export function TituloModulo({ children }) {
  return <h2 className="text-lg font-bold text-gray-900">{children}</h2>;
}

export function Vacio({ children }) {
  return <p className="py-6 text-center text-sm text-gray-500">{children}</p>;
}

export function unicos(valores) {
  return [...new Set(valores.filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
}
