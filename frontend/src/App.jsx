import { useEffect, useState } from "react";
import { AlertTriangle, ClipboardList, FileText, Package, Tags, Truck } from "lucide-react";
import { api, formatearMoneda, formatearPeriodo, periodoActual } from "./api.js";
import InventarioMensual from "./pages/InventarioMensual.jsx";
import Facturas from "./pages/Facturas.jsx";
import Despachos from "./pages/Despachos.jsx";
import Pedidos from "./pages/Pedidos.jsx";
import Catalogos from "./pages/Catalogos.jsx";

// Los cuatro pasos del procedimiento, en orden. Catálogos queda aparte como mantenimiento.
const PASOS = [
  { id: "pedidos", etiqueta: "1. Pedidos y Contrato", icono: Package, vista: Pedidos },
  { id: "facturas", etiqueta: "2. Facturas (Entradas)", icono: FileText, vista: Facturas },
  { id: "despacho", etiqueta: "3. Despacho Diario", icono: Truck, vista: Despachos },
  { id: "inventario", etiqueta: "4. Conteo Mensual (Excel)", icono: ClipboardList, vista: InventarioMensual },
];
const CATALOGOS = { id: "catalogos", etiqueta: "Catálogos", icono: Tags, vista: Catalogos };

export default function App() {
  const [seccionId, setSeccionId] = useState("inventario");
  const [periodo, setPeriodo] = useState(periodoActual());
  const [dependenciaInicial, setDependenciaInicial] = useState("");
  const [resumen, setResumen] = useState(null);

  const seccion = [...PASOS, CATALOGOS].find((s) => s.id === seccionId);
  const Vista = seccion.vista;

  // El encabezado se vuelve a leer al cambiar de mes o de pantalla, por si una pantalla cambió algo.
  useEffect(() => {
    api
      .get(`/api/inventario?mes=${periodo}`)
      .then((datos) => setResumen(datos.totales))
      .catch(() => setResumen(null));
  }, [periodo, seccionId]);

  // Desde el conteo, una salida o faltante lleva al historial de despachos de esa dependencia.
  function verSalidas(dependenciaId) {
    setDependenciaInicial(String(dependenciaId));
    setSeccionId("despacho");
  }

  const enNegativo = resumen?.estados?.NEGATIVO ?? 0;
  const sobrantes = resumen?.estados?.SOBRANTE ?? 0;

  return (
    <div className="min-h-screen">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-300 bg-white px-6 py-3">
        <div className="flex items-center gap-4">
          <span className="text-sm font-bold tracking-wide text-gray-900">SISTEMA DE INVENTARIO DE BODEGA</span>
          <div className="flex items-center gap-2">
            <span className="rounded bg-azul px-2.5 py-1 text-xs font-semibold text-white">
              {formatearPeriodo(periodo)}
            </span>
            <input
              type="month"
              aria-label="Mes activo"
              className="rounded border border-gray-300 bg-white px-2 py-1 text-xs focus:border-azul focus:outline-none"
              value={periodo}
              onChange={(e) => e.target.value && setPeriodo(e.target.value)}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-sm">
          <span className="text-gray-600">
            Valor en bodega{" "}
            <strong className="tabular-nums text-gray-900">{formatearMoneda(resumen?.valor_bodega ?? 0)}</strong>
          </span>
          {enNegativo > 0 && (
            <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
              <AlertTriangle size={14} /> {enNegativo} en negativo
            </span>
          )}
          {sobrantes > 0 && (
            <span className="inline-flex items-center gap-1 rounded bg-alerta px-2 py-0.5 text-xs font-bold text-alerta-texto">
              <AlertTriangle size={14} /> {sobrantes} sobrante{sobrantes === 1 ? "" : "s"}
            </span>
          )}
        </div>
      </header>

      <nav className="border-b border-gray-300 bg-white px-6">
        <ul className="flex items-center gap-1 overflow-x-auto">
          {PASOS.map((item) => (
            <Pestana
              key={item.id}
              item={item}
              activa={item.id === seccionId}
              onClick={setSeccionId}
              contador={item.id === "pedidos" ? enNegativo : 0}
            />
          ))}
          <li aria-hidden="true" className="mx-2 h-5 w-px bg-gray-300" />
          <Pestana item={CATALOGOS} activa={CATALOGOS.id === seccionId} onClick={setSeccionId} />
        </ul>
      </nav>

      <main className="p-4 md:p-6">
        <Vista
          periodo={periodo}
          dependenciaInicial={dependenciaInicial}
          alIrCatalogos={() => setSeccionId("catalogos")}
          alVerSalidas={verSalidas}
        />
      </main>
    </div>
  );
}

function Pestana({ item, activa, onClick, contador = 0 }) {
  const Icono = item.icono;
  return (
    <li>
      <button
        type="button"
        onClick={() => onClick(item.id)}
        className={`-mb-px flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-3 text-sm ${
          activa ? "border-azul font-semibold text-azul" : "border-transparent text-gray-600 hover:text-gray-900"
        }`}
      >
        <Icono size={16} />
        {item.etiqueta}
        {contador > 0 && (
          <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-100 px-1 text-xs font-semibold text-amber-800 ring-1 ring-amber-300">
            {contador}
          </span>
        )}
      </button>
    </li>
  );
}
