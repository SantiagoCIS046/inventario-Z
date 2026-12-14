import { useState } from "react";
import Conteos from "./pages/Conteos.jsx";
import Movimientos from "./pages/Movimientos.jsx";
import Stock from "./pages/Stock.jsx";

const SECCIONES = [
  { id: "stock", texto: "Stock", Componente: Stock },
  { id: "movimientos", texto: "Movimientos", Componente: Movimientos },
  { id: "conteos", texto: "Conteos", Componente: Conteos },
];

export default function App() {
  const [seccion, setSeccion] = useState("stock");
  const Actual = SECCIONES.find((s) => s.id === seccion).Componente;

  return (
    <div className="app">
      <h1>Inventario Acuasan</h1>
      <nav>
        {SECCIONES.map((s) => (
          <button
            key={s.id}
            className={s.id === seccion ? "activo" : ""}
            onClick={() => setSeccion(s.id)}
          >
            {s.texto}
          </button>
        ))}
      </nav>
      <Actual />
    </div>
  );
}
