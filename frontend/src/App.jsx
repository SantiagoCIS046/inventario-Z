import { useState } from "react";
import Entradas from "./pages/Entradas.jsx";
import { ArrowDownToLine, ArrowUpFromLine, ClipboardList } from "lucide-react";

const MODULOS = [
  { id: "entradas", etiqueta: "Entradas", icono: ArrowDownToLine },
  { id: "inventarios", etiqueta: "Inventarios", icono: ClipboardList },
  { id: "salidas", etiqueta: "Salidas", icono: ArrowUpFromLine },
];

export default function App() {
  const [seccionId, setSeccionId] = useState("entradas");

  return (
    <div className="min-h-screen">
      <nav className="flex items-center gap-4 border-b border-gray-300 bg-white px-6">
        <img
          src="/gestion-de-materiales.png"
          alt="Inventario Acuasan"
          className="h-7 w-7 shrink-0 object-contain"
        />
        <ul className="flex flex-wrap items-center gap-1">
          {MODULOS.map((item) => (
            <Pestana key={item.id} item={item} activa={item.id === seccionId} onClick={setSeccionId} />
          ))}
        </ul>
      </nav>
      {seccionId === "entradas" && <Entradas />}
    </div>
  );
}

function Pestana({ item, activa, onClick }) {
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
      </button>
    </li>
  );
}
