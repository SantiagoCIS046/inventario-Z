import { useEffect, useState } from "react";
import { api, formatearFecha, formatearNumero } from "../api.js";

const TIPOS = [
  { valor: "salida", texto: "Salida a cuadrilla" },
  { valor: "entrada", texto: "Entrada (compra)" },
  { valor: "ajuste", texto: "Ajuste" },
];

const FORM_VACIO = {
  producto_id: "",
  tipo: "salida",
  cantidad: "",
  proveedor_id: "",
  cuadrilla_id: "",
  observacion: "",
};

export default function Movimientos() {
  const [productos, setProductos] = useState([]);
  const [proveedores, setProveedores] = useState([]);
  const [cuadrillas, setCuadrillas] = useState([]);
  const [movimientos, setMovimientos] = useState([]);
  const [form, setForm] = useState(FORM_VACIO);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");

  async function cargar() {
    const [p, pr, c, m] = await Promise.all([
      api.get("/api/productos"),
      api.get("/api/proveedores"),
      api.get("/api/cuadrillas"),
      api.get("/api/movimientos?limite=50"),
    ]);
    setProductos(p);
    setProveedores(pr);
    setCuadrillas(c);
    setMovimientos(m);
  }

  useEffect(() => {
    cargar().catch((e) => setError(e.message));
  }, []);

  const nombreProducto = (id) => productos.find((p) => p.id === id)?.nombre ?? `#${id}`;
  const nombreProveedor = (id) => proveedores.find((p) => p.id === id)?.nombre ?? "—";
  const nombreCuadrilla = (id) => cuadrillas.find((c) => c.id === id)?.nombre ?? "—";

  function cambiar(campo, valor) {
    setForm((previo) => ({ ...previo, [campo]: valor }));
  }

  async function registrar(evento) {
    evento.preventDefault();
    setError("");
    setOk("");
    setEnviando(true);

    const cuerpo = {
      producto_id: Number(form.producto_id),
      tipo: form.tipo,
      cantidad: Number(form.cantidad),
      proveedor_id: form.tipo === "entrada" && form.proveedor_id ? Number(form.proveedor_id) : null,
      cuadrilla_id: form.tipo === "salida" && form.cuadrilla_id ? Number(form.cuadrilla_id) : null,
      observacion: form.observacion || null,
    };

    try {
      await api.post("/api/movimientos", cuerpo);
      setOk("Movimiento registrado");
      setForm({ ...FORM_VACIO, tipo: form.tipo, proveedor_id: form.proveedor_id, cuadrilla_id: form.cuadrilla_id });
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
        <h2>Registrar movimiento</h2>
        <form onSubmit={registrar}>
          <div className="grid-form">
            <label>
              Tipo
              <select value={form.tipo} onChange={(e) => cambiar("tipo", e.target.value)}>
                {TIPOS.map((t) => (
                  <option key={t.valor} value={t.valor}>{t.texto}</option>
                ))}
              </select>
            </label>

            <label>
              Producto
              <select value={form.producto_id} onChange={(e) => cambiar("producto_id", e.target.value)} required>
                <option value="">Seleccionar…</option>
                {productos.map((p) => (
                  <option key={p.id} value={p.id}>{p.nombre} ({p.unidad})</option>
                ))}
              </select>
            </label>

            <label>
              Cantidad
              <input
                type="number"
                step="0.001"
                min={form.tipo === "ajuste" ? undefined : "0.001"}
                value={form.cantidad}
                onChange={(e) => cambiar("cantidad", e.target.value)}
                required
              />
            </label>

            {form.tipo === "salida" && (
              <label>
                Cuadrilla
                <select value={form.cuadrilla_id} onChange={(e) => cambiar("cuadrilla_id", e.target.value)}>
                  <option value="">Sin cuadrilla</option>
                  {cuadrillas.map((c) => (
                    <option key={c.id} value={c.id}>{c.nombre}</option>
                  ))}
                </select>
              </label>
            )}

            {form.tipo === "entrada" && (
              <label>
                Proveedor
                <select value={form.proveedor_id} onChange={(e) => cambiar("proveedor_id", e.target.value)}>
                  <option value="">Sin proveedor</option>
                  {proveedores.map((p) => (
                    <option key={p.id} value={p.id}>{p.nombre}</option>
                  ))}
                </select>
              </label>
            )}

            <label>
              Observación
              <input value={form.observacion} onChange={(e) => cambiar("observacion", e.target.value)} />
            </label>

            <div>
              <button className="primario" type="submit" disabled={enviando}>
                {enviando ? "Guardando…" : "Registrar"}
              </button>
            </div>
          </div>
        </form>
        {error && <p className="mensaje-error">{error}</p>}
        {ok && <p className="mensaje-ok">{ok}</p>}
      </div>

      <div className="card">
        <h2>Últimos movimientos</h2>
        {movimientos.length === 0 ? (
          <p className="vacio">Aún no hay movimientos.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Tipo</th>
                <th>Producto</th>
                <th className="numero">Cantidad</th>
                <th>Proveedor / Cuadrilla</th>
                <th>Observación</th>
              </tr>
            </thead>
            <tbody>
              {movimientos.map((m) => (
                <tr key={m.id}>
                  <td>{formatearFecha(m.fecha)}</td>
                  <td>{m.tipo}</td>
                  <td>{nombreProducto(m.producto_id)}</td>
                  <td className={`numero ${m.tipo === "salida" ? "negativo" : "positivo"}`}>
                    {m.tipo === "salida" ? "−" : "+"}
                    {formatearNumero(m.cantidad)}
                  </td>
                  <td>
                    {m.proveedor_id ? nombreProveedor(m.proveedor_id) : nombreCuadrilla(m.cuadrilla_id)}
                  </td>
                  <td>{m.observacion || ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
