import { useState } from "react";
import { ArrowDownToLine, ArrowUpFromLine, ClipboardList, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import Entradas from "./pages/Entradas.jsx";

const MODULOS = [
  { id: "entradas", etiqueta: "Entradas", icono: ArrowDownToLine },
  { id: "inventarios", etiqueta: "Inventarios", icono: ClipboardList },
  { id: "salidas", etiqueta: "Salidas", icono: ArrowUpFromLine },
];

export default function App() {
  const [seccionId, setSeccionId] = useState("entradas");
  const [colapsado, setColapsado] = useState(false);

  return (
    <div className="flex min-h-screen">
      <aside
        className={`flex shrink-0 flex-col border-r border-gray-300 bg-white transition-all duration-200 ${
          colapsado ? "w-16" : "w-56"
        }`}
      >
        <div
          className={`flex border-b border-gray-200 ${
            colapsado ? "flex-col items-center gap-2 px-2 py-3" : "items-center justify-between px-4 py-3"
          }`}
        >
          <img
            src="/gestion-de-materiales.png"
            alt="Inventario Acuasan"
            className="h-7 w-7 shrink-0 object-contain"
          />
          <button
            type="button"
            onClick={() => setColapsado((v) => !v)}
            title={colapsado ? "Mostrar menú" : "Ocultar menú"}
            aria-label={colapsado ? "Mostrar menú" : "Ocultar menú"}
            className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-900"
          >
            {colapsado ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </button>
        </div>

        <nav className="flex-1 p-2">
          <ul className="space-y-1">
            {MODULOS.map((item) => (
              <ModuloItem
                key={item.id}
                item={item}
                activo={item.id === seccionId}
                colapsado={colapsado}
                onClick={setSeccionId}
              />
            ))}
          </ul>
        </nav>
      </aside>

      <main className="min-w-0 flex-1">
        {seccionId === "entradas" && <Entradas />}
      </main>
    </div>
  );
}

function ModuloItem({ item, activo, colapsado, onClick }) {
  const Icono = item.icono;
  return (
    <li>
      <button
        type="button"
        onClick={() => onClick(item.id)}
        title={item.etiqueta}
        aria-label={item.etiqueta}
        className={`flex w-full items-center rounded-lg py-2.5 text-sm transition-colors ${
          colapsado ? "justify-center px-2" : "gap-3 px-3"
        } ${
          activo
            ? "bg-cabecera/70 font-semibold text-azul"
            : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
        }`}
      >
        <Icono size={18} className="shrink-0" />
        {!colapsado && <span className="truncate">{item.etiqueta}</span>}
      </button>
    </li>
  );
}
