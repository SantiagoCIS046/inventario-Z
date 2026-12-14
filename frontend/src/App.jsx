import { useEffect, useState } from "react";

const API = import.meta.env.VITE_API_URL || "http://localhost:8000";

export default function App() {
  const [estado, setEstado] = useState("consultando...");
  const [productos, setProductos] = useState([]);

  useEffect(() => {
    fetch(`${API}/health`)
      .then((r) => r.json())
      .then((d) => setEstado(d.status))
      .catch(() => setEstado("sin conexión con la API"));

    fetch(`${API}/api/productos`)
      .then((r) => r.json())
      .then(setProductos)
      .catch(() => setProductos([]));
  }, []);

  return (
    <main style={{ fontFamily: "sans-serif", padding: 24 }}>
      <h1>Inventario Acuasan</h1>
      <p>Estado de la API: <strong>{estado}</strong></p>

      <h2>Productos</h2>
      {productos.length === 0 ? (
        <p>No hay productos registrados.</p>
      ) : (
        <ul>
          {productos.map((p) => (
            <li key={p.id}>{p.nombre} ({p.unidad})</li>
          ))}
        </ul>
      )}
    </main>
  );
}
