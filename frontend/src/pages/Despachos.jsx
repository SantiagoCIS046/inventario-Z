import { useEffect, useMemo, useState } from "react";
import { api, formatearFecha, formatearMoneda, formatearNumero, periodoActual } from "../api.js";
import {
  Campo,
  Mensaje,
  Tarjeta,
  Vacio,
  claseInput,
  claseNum,
  claseTd,
  claseTh,
  clasePrimario,
} from "../components/ui.jsx";

const FORM_VACIO = { cuadrilla_id: "", producto_id: "", cantidad: "", observacion: "" };

export default function Despachos() {
  const [periodo, setPeriodo] = useState(periodoActual());
  const [cuadrillas, setCuadrillas] = useState([]);
  const [productos, setProductos] = useState([]);
  const [costos, setCostos] = useState({});
  const [historial, setHistorial] = useState([]);
  const [form, setForm] = useState(FORM_VACIO);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");

  async function cargar() {
    try {
      const [cu, stock, inventario, movimientos] = await Promise.all([
        api.get("/api/cuadrillas"),
        api.get("/api/stock"),
        api.get(`/api/inventario?mes=${periodo}`),
        api.get(`/api/movimientos?tipo=salida&mes=${periodo}&limite=500`),
      ]);
      setCuadrillas(cu);
      setProductos(stock);
      setCostos(Object.fromEntries(inventario.filas.map((f) => [f.producto_id, f.costo_unitario])));
      setHistorial(movimientos);
      setError("");
    } catch (e) {
      setError(e.message);
    }
  }

  useEffect(() => {
    cargar();
  }, [periodo]);

  const cuadrilla = cuadrillas.find((c) => String(c.id) === form.cuadrilla_id);
  const producto = productos.find((p) => String(p.producto_id) === form.producto_id);
  const costo = producto ? costos[producto.producto_id] : null;
  const totalEstimado = costo != null && form.cantidad ? costo * Number(form.cantidad) : null;

  const nombreCuadrilla = (id) => cuadrillas.find((c) => c.id === id)?.nombre ?? "—";
  const nombreProducto = (id) => productos.find((p) => p.producto_id === id)?.nombre ?? "—";

  // Consumo del mes agrupado por cuadrilla, valorizado con el costo de cada despacho.
  const consumoPorCuadrilla = useMemo(() => {
    const mapa = new Map();
    for (const m of historial) {
      const actual = mapa.get(m.cuadrilla_id) ?? { despachos: 0, total: 0 };
      actual.despachos += 1;
      actual.total += Number(m.cantidad) * Number(m.costo_unitario ?? 0);
      mapa.set(m.cuadrilla_id, actual);
    }
    return [...mapa.entries()].map(([id, valor]) => ({ id, nombre: nombreCuadrilla(id), ...valor }));
  }, [historial, cuadrillas]);

  async function despachar(evento) {
    evento.preventDefault();
    setError("");
    setOk("");
    setEnviando(true);
    try {
      await api.post("/api/movimientos", {
        producto_id: Number(form.producto_id),
        tipo: "salida",
        cantidad: Number(form.cantidad),
        cuadrilla_id: Number(form.cuadrilla_id),
        area_id: cuadrilla?.area_id ?? null,
        observacion: form.observacion || null,
      });
      setOk(`Despacho registrado: ${form.cantidad} × ${producto.nombre} para ${cuadrilla.nombre}`);
      setForm({ ...FORM_VACIO, cuadrilla_id: form.cuadrilla_id });
      await cargar();
    } catch (e) {
      setError(e.message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="grid gap-4 xl:grid-cols-[360px_1fr]">
      <div className="space-y-4">
        <Tarjeta titulo="Nuevo despacho">
          <form onSubmit={despachar} className="space-y-3">
            <Campo etiqueta="Cuadrilla">
              <select className={claseInput} required value={form.cuadrilla_id} onChange={(e) => setForm({ ...form, cuadrilla_id: e.target.value })}>
                <option value="">Seleccionar…</option>
                {cuadrillas.map((c) => (
                  <option key={c.id} value={c.id}>{c.nombre}</option>
                ))}
              </select>
            </Campo>
            <Campo etiqueta="Producto">
              <select className={claseInput} required value={form.producto_id} onChange={(e) => setForm({ ...form, producto_id: e.target.value })}>
                <option value="">Seleccionar…</option>
                {productos.map((p) => (
                  <option key={p.producto_id} value={p.producto_id}>
                    {p.nombre} (stock {formatearNumero(p.stock_teorico)})
                  </option>
                ))}
              </select>
            </Campo>
            <div className="grid grid-cols-2 gap-3">
              <Campo etiqueta="Cantidad">
                <input
                  type="number"
                  min="0.001"
                  step="0.001"
                  max={producto ? producto.stock_teorico : undefined}
                  required
                  className={claseInput}
                  value={form.cantidad}
                  onChange={(e) => setForm({ ...form, cantidad: e.target.value })}
                />
              </Campo>
              <Campo etiqueta="Costo unitario">
                <div className="py-1.5 text-sm font-normal tabular-nums text-gray-800">{formatearMoneda(costo)}</div>
              </Campo>
            </div>
            <Campo etiqueta="Observación">
              <input className={claseInput} value={form.observacion} onChange={(e) => setForm({ ...form, observacion: e.target.value })} />
            </Campo>
            <div className="flex items-center justify-between rounded bg-gray-50 px-3 py-2 text-sm">
              <span className="text-gray-600">Costo del despacho</span>
              <strong className="tabular-nums">{formatearMoneda(totalEstimado)}</strong>
            </div>
            <button type="submit" className={`${clasePrimario} w-full justify-center`} disabled={enviando}>
              {enviando ? "Registrando…" : "Registrar despacho"}
            </button>
          </form>
          <div className="mt-3 space-y-2">
            <Mensaje>{error}</Mensaje>
            <Mensaje tipo="ok">{ok}</Mensaje>
          </div>
        </Tarjeta>

        <Tarjeta titulo="Consumo del mes por cuadrilla">
          {consumoPorCuadrilla.length === 0 ? (
            <Vacio>No hay despachos en este mes.</Vacio>
          ) : (
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className={claseTh}>Cuadrilla</th>
                  <th className={`${claseTh} text-right`}>Despachos</th>
                  <th className={`${claseTh} text-right`}>Costo (COP)</th>
                </tr>
              </thead>
              <tbody>
                {consumoPorCuadrilla.map((c) => (
                  <tr key={c.id} className="odd:bg-white even:bg-zebra">
                    <td className={claseTd}>{c.nombre}</td>
                    <td className={`${claseTd} ${claseNum}`}>{c.despachos}</td>
                    <td className={`${claseTd} ${claseNum}`}>{formatearMoneda(c.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Tarjeta>
      </div>

      <Tarjeta
        titulo="Historial de despachos"
        acciones={
          <input
            type="month"
            className={claseInput}
            value={periodo}
            onChange={(e) => e.target.value && setPeriodo(e.target.value)}
          />
        }
      >
        {historial.length === 0 ? (
          <Vacio>No hay despachos registrados en este mes.</Vacio>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className={claseTh}>Fecha</th>
                  <th className={claseTh}>Cuadrilla</th>
                  <th className={claseTh}>Producto</th>
                  <th className={`${claseTh} text-right`}>Cantidad</th>
                  <th className={`${claseTh} text-right`}>Costo unit.</th>
                  <th className={`${claseTh} text-right`}>Total</th>
                  <th className={claseTh}>Observación</th>
                </tr>
              </thead>
              <tbody>
                {historial.map((m) => (
                  <tr key={m.id} className="odd:bg-white even:bg-zebra">
                    <td className={claseTd}>{formatearFecha(m.fecha)}</td>
                    <td className={claseTd}>{nombreCuadrilla(m.cuadrilla_id)}</td>
                    <td className={claseTd}>{nombreProducto(m.producto_id)}</td>
                    <td className={`${claseTd} ${claseNum}`}>{formatearNumero(m.cantidad)}</td>
                    <td className={`${claseTd} ${claseNum}`}>{formatearMoneda(m.costo_unitario)}</td>
                    <td className={`${claseTd} ${claseNum}`}>
                      {formatearMoneda(Number(m.cantidad) * Number(m.costo_unitario ?? 0))}
                    </td>
                    <td className={`${claseTd} text-gray-500`}>{m.observacion ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Tarjeta>
    </div>
  );
}
