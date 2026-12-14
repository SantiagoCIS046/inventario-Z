import { useEffect, useMemo, useState } from "react";
import { api, formatearFecha, formatearNumero } from "../api.js";

export default function Conteos() {
  const [stock, setStock] = useState([]);
  const [conteos, setConteos] = useState([]);
  const [fisicos, setFisicos] = useState({});
  const [observacion, setObservacion] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [resultado, setResultado] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");

  async function cargar() {
    const [s, c] = await Promise.all([api.get("/api/stock"), api.get("/api/conteos")]);
    setStock(s);
    setConteos(c);
  }

  useEffect(() => {
    cargar().catch((e) => setError(e.message));
  }, []);

  const filtrados = useMemo(() => {
    const texto = busqueda.trim().toLowerCase();
    if (!texto) return stock;
    return stock.filter(
      (p) => p.nombre.toLowerCase().includes(texto) || p.categoria.toLowerCase().includes(texto)
    );
  }, [stock, busqueda]);

  const contados = Object.values(fisicos).filter((v) => v !== "" && v !== undefined).length;

  function cambiarFisico(productoId, valor) {
    setFisicos((previo) => ({ ...previo, [productoId]: valor }));
  }

  async function guardar() {
    setError("");
    setResultado(null);
    const detalles = Object.entries(fisicos)
      .filter(([, v]) => v !== "" && v !== undefined)
      .map(([id, v]) => ({ producto_id: Number(id), cantidad_fisica: Number(v) }));

    if (detalles.length === 0) {
      setError("Ingresa la cantidad física de al menos un producto");
      return;
    }

    setEnviando(true);
    try {
      const respuesta = await api.post("/api/conteos", {
        observacion: observacion || null,
        detalles,
      });
      setResultado(respuesta);
      setFisicos({});
      setObservacion("");
      await cargar();
    } catch (e) {
      setError(e.message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <>
      <div className="card">
        <h2>Nuevo conteo mensual</h2>
        <div className="grid-form" style={{ marginBottom: 16 }}>
          <label>
            Observación
            <input
              value={observacion}
              onChange={(e) => setObservacion(e.target.value)}
              placeholder="Ej. Conteo diciembre"
            />
          </label>
          <label>
            Buscar producto
            <input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Nombre o categoría" />
          </label>
          <div>
            <button className="primario" onClick={guardar} disabled={enviando}>
              {enviando ? "Guardando…" : `Guardar conteo (${contados})`}
            </button>
          </div>
        </div>

        {error && <p className="mensaje-error">{error}</p>}

        {filtrados.length === 0 ? (
          <p className="vacio">No hay productos registrados.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Producto</th>
                <th>Categoría</th>
                <th>Unidad</th>
                <th className="numero">Stock teórico</th>
                <th className="numero">Conteo físico</th>
              </tr>
            </thead>
            <tbody>
              {filtrados.map((p) => (
                <tr key={p.producto_id} className={p.bajo_minimo ? "alerta" : ""}>
                  <td>{p.nombre}</td>
                  <td>{p.categoria}</td>
                  <td>{p.unidad}</td>
                  <td className="numero">{formatearNumero(p.stock_teorico)}</td>
                  <td className="numero">
                    <input
                      className="cantidad"
                      type="number"
                      step="0.001"
                      min="0"
                      value={fisicos[p.producto_id] ?? ""}
                      onChange={(e) => cambiarFisico(p.producto_id, e.target.value)}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {resultado && (
        <div className="card">
          <h2>Resultado del conteo #{resultado.id}</h2>
          <table>
            <thead>
              <tr>
                <th>Producto</th>
                <th className="numero">Teórico</th>
                <th className="numero">Físico</th>
                <th className="numero">Diferencia</th>
                <th className="numero">Consumo del período</th>
              </tr>
            </thead>
            <tbody>
              {resultado.resumen.map((r) => (
                <tr key={r.producto_id}>
                  <td>{r.nombre}</td>
                  <td className="numero">{formatearNumero(r.stock_teorico)}</td>
                  <td className="numero">{formatearNumero(r.cantidad_fisica)}</td>
                  <td className={`numero ${r.diferencia < 0 ? "negativo" : r.diferencia > 0 ? "positivo" : ""}`}>
                    {r.sin_conteo_previo
                      ? "—"
                      : `${r.diferencia > 0 ? "+" : ""}${formatearNumero(r.diferencia)}`}
                  </td>
                  <td className="numero">
                    {r.sin_conteo_previo ? "Conteo inicial" : formatearNumero(r.consumo_periodo)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="card">
        <h2>Conteos anteriores</h2>
        {conteos.length === 0 ? (
          <p className="vacio">Aún no hay conteos.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Observación</th>
                <th className="numero">Productos</th>
              </tr>
            </thead>
            <tbody>
              {conteos.map((c) => (
                <tr key={c.id}>
                  <td>{formatearFecha(c.fecha)}</td>
                  <td>{c.observacion || ""}</td>
                  <td className="numero">{c.productos}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
