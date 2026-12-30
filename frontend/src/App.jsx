import { useCallback, useState } from "react";
import {
  AlertTriangle,
  ArrowDownToLine,
  CheckCircle2,
  History,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
} from "lucide-react";
import Entradas from "./pages/Entradas.jsx";
import Inventario from "./pages/Inventario.jsx";
import Historial from "./pages/Historial.jsx";
import { reiniciarDatos } from "./almacen.js";

const VISTAS = [
  { id: "entradas", etiqueta: "Entradas (Facturas)", icono: ArrowDownToLine },
  { id: "inventario", etiqueta: "Inventario", icono: Package },
  { id: "historial", etiqueta: "Historial de Facturas", icono: History },
];

const DURACION_NOTIFICACION_MS = 4000;

export default function App() {
  const [vista, setVista] = useState("entradas");
  const [colapsado, setColapsado] = useState(false);
  const [notificaciones, setNotificaciones] = useState([]);
  // `id` cambia en cada guardado para que el inventario vuelva a resaltar las filas tocadas.
  const [resaltado, setResaltado] = useState({ id: 0, codigos: [] });

  const notificar = useCallback((tipo, texto) => {
    const id = `${Date.now()}-${Math.random()}`;
    setNotificaciones((lista) => [...lista, { id, tipo, texto }]);
    setTimeout(() => {
      setNotificaciones((lista) => lista.filter((n) => n.id !== id));
    }, DURACION_NOTIFICACION_MS);
  }, []);

  // Tras guardar una factura se pasa al inventario y se marcan los productos afectados.
  const alGuardar = useCallback((codigos) => {
    setResaltado((previo) => ({ id: previo.id + 1, codigos }));
    setVista("inventario");
  }, []);

  function reiniciar() {
    const confirmado = window.confirm(
      "¿Reiniciar los datos de prueba? Se borran las facturas registradas y el inventario vuelve a los 6 productos iniciales."
    );
    if (!confirmado) return;
    reiniciarDatos();
    setResaltado({ id: 0, codigos: [] });
    notificar("ok", "Datos de prueba reiniciados.");
  }

  return (
    <div className="flex min-h-screen">
      <aside
        className={`flex shrink-0 flex-col border-r border-gray-300 bg-white transition-all duration-200 ${
          colapsado ? "w-16" : "w-60"
        }`}
      >
        <div
          className={`flex border-b border-gray-200 ${
            colapsado ? "flex-col items-center gap-2 px-2 py-3" : "items-center justify-between gap-2 px-4 py-4"
          }`}
        >
          <div className="flex min-w-0 items-center gap-3">
            <img src="/gestion-de-materiales.png" alt="Inventario Acuasan" className="h-8 w-8 shrink-0 object-contain" />
            {!colapsado && (
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-gray-900">Inventario Acuasan</p>
                <p className="truncate text-xs text-gray-500">Gestión de materiales</p>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setColapsado((v) => !v)}
            title={colapsado ? "Mostrar menú" : "Ocultar menú"}
            aria-label={colapsado ? "Mostrar menú" : "Ocultar menú"}
            className="shrink-0 rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-900"
          >
            {colapsado ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </button>
        </div>

        <nav className={`flex-1 ${colapsado ? "p-2" : "p-3"}`}>
          <ul className="space-y-1">
            {VISTAS.map(({ id, etiqueta, icono: Icono }) => (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => setVista(id)}
                  title={etiqueta}
                  aria-label={etiqueta}
                  aria-current={vista === id ? "page" : undefined}
                  className={`flex w-full items-center rounded-lg py-2.5 text-left text-sm transition-colors ${
                    colapsado ? "justify-center px-2" : "gap-3 px-3"
                  } ${
                    vista === id
                      ? "bg-cabecera/70 font-semibold text-azul"
                      : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                  }`}
                >
                  <Icono size={18} className="shrink-0" />
                  {!colapsado && <span className="truncate">{etiqueta}</span>}
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <div className={`border-t border-gray-200 ${colapsado ? "p-2" : "p-3"}`}>
          <button
            type="button"
            onClick={reiniciar}
            title="Reiniciar datos de prueba"
            aria-label="Reiniciar datos de prueba"
            className={`flex w-full items-center rounded-lg py-2 text-left text-sm text-gray-600 hover:bg-gray-100 hover:text-gray-900 ${
              colapsado ? "justify-center px-2" : "gap-2 px-3"
            }`}
          >
            <RotateCcw size={16} className="shrink-0" />
            {!colapsado && <span className="truncate">Reiniciar datos de prueba</span>}
          </button>
        </div>
      </aside>

      <main className="min-w-0 flex-1 p-6">
        {/* Las vistas se mantienen montadas para no perder lo que se esté digitando al cambiar de vista. */}
        <div className={vista === "entradas" ? "" : "hidden"}>
          <Entradas notificar={notificar} alGuardar={alGuardar} />
        </div>
        <div className={vista === "inventario" ? "" : "hidden"}>
          <Inventario resaltado={resaltado} />
        </div>
        <div className={vista === "historial" ? "" : "hidden"}>
          <Historial />
        </div>
      </main>

      <Notificaciones lista={notificaciones} />
    </div>
  );
}

function Notificaciones({ lista }) {
  return (
    <div aria-live="polite" className="pointer-events-none fixed right-4 top-4 z-50 flex w-96 flex-col gap-2">
      {lista.map((n) => {
        const esError = n.tipo === "error";
        const Icono = esError ? AlertTriangle : CheckCircle2;
        return (
          <div
            key={n.id}
            role="status"
            className={`pointer-events-auto flex items-start gap-2 rounded-lg px-4 py-3 text-sm shadow-lg ring-1 ${
              esError ? "bg-alerta text-alerta-texto ring-alerta-texto/30" : "bg-ok text-ok-texto ring-ok-texto/30"
            }`}
          >
            <Icono size={16} className="mt-0.5 shrink-0" />
            <span>{n.texto}</span>
          </div>
        );
      })}
    </div>
  );
}
