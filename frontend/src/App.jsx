import { useState } from "react";
import { ClipboardList, Package, Tags, Truck } from "lucide-react";
import InventarioMensual from "./pages/InventarioMensual.jsx";
import Despachos from "./pages/Despachos.jsx";
import Pedidos from "./pages/Pedidos.jsx";
import Catalogos from "./pages/Catalogos.jsx";

const SECCIONES = [
  { id: "inventario", etiqueta: "Inventario y Conteo Mensual", icono: ClipboardList, vista: InventarioMensual },
  { id: "despacho", etiqueta: "Despacho a Cuadrillas", icono: Truck, vista: Despachos },
  { id: "pedidos", etiqueta: "Proveedores y Pedidos", icono: Package, vista: Pedidos },
  { id: "catalogos", etiqueta: "Catálogos", icono: Tags, vista: Catalogos },
];

export default function App() {
  const [seccionId, setSeccionId] = useState("inventario");
  const seccion = SECCIONES.find((s) => s.id === seccionId);
  const Vista = seccion.vista;

  return (
    <div className="min-h-screen">
      <header className="flex items-center justify-between border-b border-gray-300 bg-white px-6 py-3">
        <div className="text-sm tracking-wide">
          <span className="font-bold text-gray-900">INVENTARIO</span>
          <span className="text-gray-400"> | GESTIÓN DE ALMACÉN</span>
        </div>
        <span className="text-xs text-gray-500">Operador</span>
      </header>

      <nav className="border-b border-gray-300 bg-white px-6">
        <ul className="flex gap-1 overflow-x-auto">
          {SECCIONES.map(({ id, etiqueta, icono: Icono }) => {
            const activa = id === seccionId;
            return (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => setSeccionId(id)}
                  className={`-mb-px flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-3 text-sm ${
                    activa
                      ? "border-azul font-semibold text-azul"
                      : "border-transparent text-gray-600 hover:text-gray-900"
                  }`}
                >
                  <Icono size={16} />
                  {etiqueta}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      <main className="p-4 md:p-6">
        <Vista alIrCatalogos={() => setSeccionId("catalogos")} />
      </main>
    </div>
  );
}
