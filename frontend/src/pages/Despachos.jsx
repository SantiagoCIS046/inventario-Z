import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Send } from "lucide-react";
import { api, formatearMoneda, formatearNumero } from "../api.js";
import {
  Campo,
  Mensaje,
  Tarjeta,
  TituloModulo,
  Vacio,
  claseInput,
  claseNum,
  claseTd,
  claseTh,
  clasePrimario,
} from "../components/ui.jsx";

const FORM_VACIO = {
  dependencia_id: "",
  producto_id: "",
  cuadrilla_id: "",
  cantidad: "",
  fecha: hoy(),
  nota: "",
};

export default function Despachos({ periodo, dependenciaInicial }) {
  const [dependencias, setDependencias] = useState([]);
  const [cuadrillas, setCuadrillas] = useState([]);
  const [productos, setProductos] = useState([]);
  const [acumulado, setAcumulado] = useState([]); // acumulado del mes por dependencia
  const [historial, setHistorial] = useState([]);
  const [filtroHistorial, setFiltroHistorial] = useState(dependenciaInicial ?? "");
  const [form, setForm] = useState(FORM_VACIO);
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const [enviando, setEnviando] = useState(false);

  // Al llegar desde el conteo, se fija la dependencia que el operador quiere revisar.
  useEffect(() => {
    if (dependenciaInicial) {
      setFiltroHistorial(dependenciaInicial);
      setForm((f) => ({ ...f, dependencia_id: dependenciaInicial, producto_id: "", cuadrilla_id: "" }));
    }
  }, [dependenciaInicial]);

  async function cargar() {
    try {
      const [deps, cuads, prods] = await Promise.all([
        api.get("/api/dependencias"),
        api.get("/api/cuadrillas"),
        api.get("/api/productos"),
      ]);
      const acumulados = await Promise.all(
        deps.map((d) => api.get(`/api/dependencias/${d.id}/acumulado?mes=${periodo}`).then((a) => ({ id: d.id, ...a })))
      );
      setDependencias(deps);
      setCuadrillas(cuads);
      setProductos(prods);
      setAcumulado(acumulados);
    } catch (e) {
      setError(e.message);
    }
  }

  async function cargarHistorial() {
    try {
      const url = `/api/despachos?mes=${periodo}&limite=500` + (filtroHistorial ? `&dependencia_id=${filtroHistorial}` : "");
      setHistorial(await api.get(url));
    } catch (e) {
      setError(e.message);
    }
  }

  useEffect(() => {
    cargar();
  }, [periodo]);

  useEffect(() => {
    cargarHistorial();
  }, [periodo, filtroHistorial]);

  // Al elegir la dependencia, el catálogo se filtra a sus insumos permitidos.
  const productosPermitidos = form.dependencia_id
    ? productos.filter((p) => String(p.dependencia_id) === String(form.dependencia_id))
    : [];
  const cuadrillasPermitidas = form.dependencia_id
    ? cuadrillas.filter((c) => String(c.dependencia_id) === String(form.dependencia_id))
    : [];

  const seleccionado = useMemo(
    () => productos.find((p) => String(p.id) === String(form.producto_id)),
    [productos, form.producto_id]
  );

  // Acumulado del mes de la dependencia elegida, y del material elegido dentro de ella.
  const acumuladoDependencia = acumulado.find((a) => String(a.id) === String(form.dependencia_id));
  const acumuladoMaterial = acumuladoDependencia?.productos.find(
    (p) => String(p.producto_id) === String(form.producto_id)
  );
  const cantidadAcumulada = seleccionado
    ? Number(acumuladoMaterial?.cantidad ?? 0)
    : (acumuladoDependencia?.productos ?? []).reduce((suma, p) => suma + Number(p.cantidad), 0);

  const disponible = Number(seleccionado?.stock_facturado ?? 0);
  const pedida = Number(form.cantidad) || 0;
  const faltante = seleccionado && pedida > disponible ? pedida - disponible : 0;

  async function enviar(evento, confirmarNegativo = false) {
    evento.preventDefault();
    setError("");
    setOk("");
    setEnviando(true);
    try {
      const datos = await api.post("/api/despachos", {
        dependencia_id: Number(form.dependencia_id),
        producto_id: Number(form.producto_id),
        cuadrilla_id: form.cuadrilla_id ? Number(form.cuadrilla_id) : null,
        cantidad: pedida,
        fecha: form.fecha || null,
        nota: form.nota || null,
        confirmar_negativo: confirmarNegativo,
      });
      setOk(
        Number(datos.cantidad_negativa) > 0
          ? `Despacho registrado. ${formatearNumero(datos.cantidad_negativa)} unidades quedaron en negativo, pendientes de factura.`
          : "Despacho registrado."
      );
      setForm({ ...FORM_VACIO, dependencia_id: form.dependencia_id, fecha: form.fecha });
      await cargar();
      await cargarHistorial();
    } catch (e) {
      setError(e.message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="space-y-4">
      <TituloModulo>3. Despacho Diario</TituloModulo>
      <Tarjeta titulo="Despacho diario a dependencia">
        <form onSubmit={(e) => enviar(e, false)} className="grid gap-3 md:grid-cols-3 xl:grid-cols-6">
          <Campo etiqueta="Dependencia solicitante">
            <select
              className={claseInput}
              required
              value={form.dependencia_id}
              onChange={(e) => setForm({ ...form, dependencia_id: e.target.value, producto_id: "", cuadrilla_id: "" })}
            >
              <option value="">Seleccionar…</option>
              {dependencias.map((d) => (
                <option key={d.id} value={d.id}>{d.nombre}</option>
              ))}
            </select>
          </Campo>
          <Campo etiqueta="Material" className="md:col-span-2">
            <select
              className={claseInput}
              required
              disabled={!form.dependencia_id}
              value={form.producto_id}
              onChange={(e) => setForm({ ...form, producto_id: e.target.value })}
            >
              <option value="">{form.dependencia_id ? "Seleccionar…" : "Elige la dependencia primero"}</option>
              {productosPermitidos.map((p) => (
                <option key={p.id} value={p.id}>{p.nombre}</option>
              ))}
            </select>
          </Campo>
          <Campo etiqueta="Cuadrilla (opcional)">
            <select
              className={claseInput}
              disabled={!form.dependencia_id}
              value={form.cuadrilla_id}
              onChange={(e) => setForm({ ...form, cuadrilla_id: e.target.value })}
            >
              <option value="">Sin cuadrilla</option>
              {cuadrillasPermitidas.map((c) => (
                <option key={c.id} value={c.id}>{c.nombre}</option>
              ))}
            </select>
          </Campo>
          <Campo etiqueta="Cantidad">
            <input
              type="number"
              min="0.001"
              step="0.001"
              required
              className={claseInput}
              value={form.cantidad}
              onChange={(e) => setForm({ ...form, cantidad: e.target.value })}
            />
          </Campo>
          <Campo etiqueta="Fecha">
            <input
              type="date"
              className={claseInput}
              value={form.fecha}
              onChange={(e) => setForm({ ...form, fecha: e.target.value })}
            />
          </Campo>
          <Campo etiqueta="Observación" className="md:col-span-2 xl:col-span-4">
            <input
              className={claseInput}
              placeholder="Para qué labor o reparación"
              value={form.nota}
              onChange={(e) => setForm({ ...form, nota: e.target.value })}
            />
          </Campo>

          {form.dependencia_id && (
            <div className="rounded bg-gray-50 px-3 py-2 text-xs text-gray-700 md:col-span-3 xl:col-span-6">
              <p>
                Stock disponible en bodega:{" "}
                <strong className="tabular-nums">{seleccionado ? formatearNumero(seleccionado.stock_facturado) : "—"}</strong>
                {seleccionado && Number(seleccionado.cantidad_negativos) > 0 && (
                  <span className="text-amber-700"> · {formatearNumero(seleccionado.cantidad_negativos)} en negativo</span>
                )}
              </p>
              <p className="mt-1">
                Acumulado del mes para {acumuladoDependencia?.dependencia ?? "esta dependencia"}:{" "}
                <strong className="tabular-nums">{formatearNumero(cantidadAcumulada)}</strong>{" "}
                {seleccionado ? `unidades de ${seleccionado.nombre}` : "unidades de todos sus materiales"} ·{" "}
                <strong className="tabular-nums">{formatearMoneda(acumuladoDependencia?.costo_total ?? 0)}</strong>{" "}
                en el mes
              </p>
            </div>
          )}

          <div className="md:col-span-3 xl:col-span-6">
            <button type="submit" className={clasePrimario} disabled={enviando || faltante > 0}>
              <Send size={16} /> Registrar despacho
            </button>
          </div>
        </form>

        {faltante > 0 && (
          <div className="mt-4 rounded border border-amber-300 bg-amber-50 p-3">
            <p className="flex items-start gap-2 text-sm text-amber-900">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" />
              <span>
                Pides {formatearNumero(pedida)} y el stock facturado es {formatearNumero(disponible)}.
                Faltan <strong>{formatearNumero(faltante)}</strong>. Solo puedes continuar si el material
                existe físicamente en bodega y aún no lo ha facturado el proveedor; esas unidades quedarán
                registradas como negativo.
              </span>
            </p>
            <button
              type="button"
              className="mt-3 inline-flex items-center gap-1.5 rounded bg-amber-600 px-3 py-1.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
              disabled={enviando}
              onClick={(e) => enviar(e, true)}
            >
              Registrar diferencia como Negativo (físico sin facturar): {formatearNumero(faltante)} uds
            </button>
          </div>
        )}

        <div className="mt-3">
          <Mensaje>{error}</Mensaje>
          <Mensaje tipo="ok">{ok}</Mensaje>
        </div>
      </Tarjeta>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Tarjeta titulo={`Historial de salidas del mes`}>
          <div className="mb-3 flex items-end gap-3">
            <Campo etiqueta="Dependencia">
              <select className={claseInput} value={filtroHistorial} onChange={(e) => setFiltroHistorial(e.target.value)}>
                <option value="">Todas</option>
                {dependencias.map((d) => (
                  <option key={d.id} value={d.id}>{d.nombre}</option>
                ))}
              </select>
            </Campo>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className={claseTh}>Fecha</th>
                  <th className={claseTh}>Dependencia</th>
                  <th className={claseTh}>Material</th>
                  <th className={`${claseTh} text-right`}>Cantidad</th>
                  <th className={claseTh}>Tipo</th>
                  <th className={`${claseTh} text-right`}>En negativo</th>
                  <th className={`${claseTh} text-right`}>Costo total</th>
                  <th className={claseTh}>Observación</th>
                </tr>
              </thead>
              <tbody>
                {historial.map((d) => (
                  <tr key={d.id} className="odd:bg-white even:bg-zebra">
                    <td className={claseTd}>{d.fecha}</td>
                    <td className={claseTd}>{d.dependencia}</td>
                    <td className={claseTd}>{d.producto}</td>
                    <td className={`${claseTd} ${claseNum}`}>{formatearNumero(d.cantidad)}</td>
                    <td className={claseTd}>
                      {d.es_negativo ? (
                        <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">Con negativo</span>
                      ) : (
                        <span className="rounded bg-gray-100 px-2 py-0.5 text-xs text-gray-600">Normal</span>
                      )}
                    </td>
                    <td className={`${claseTd} ${claseNum} ${d.es_negativo ? "font-semibold text-amber-700" : "text-gray-400"}`}>
                      {formatearNumero(d.cantidad_negativa)}
                    </td>
                    <td className={`${claseTd} ${claseNum}`}>{formatearMoneda(d.costo_total)}</td>
                    <td className={`${claseTd} text-xs text-gray-600`}>{d.nota ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {historial.length === 0 && <Vacio>Todavía no hay salidas en este mes.</Vacio>}
        </Tarjeta>

        <Tarjeta titulo="Acumulado del mes por dependencia">
          <ul className="space-y-4">
            {acumulado.map((a) => (
              <li key={a.id}>
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-sm font-semibold">{a.dependencia}</p>
                  <p className="text-sm font-semibold tabular-nums">{formatearMoneda(a.costo_total)}</p>
                </div>
                <p className="text-xs text-gray-500">
                  {a.productos.length} materiales ·{" "}
                  {formatearNumero(a.productos.reduce((s, p) => s + Number(p.cantidad), 0))} unidades
                  {a.productos.some((p) => Number(p.cantidad_negativa) > 0) && (
                    <span className="text-amber-700">
                      {" "}· {formatearNumero(a.productos.reduce((s, p) => s + Number(p.cantidad_negativa), 0))} en negativo
                    </span>
                  )}
                </p>
              </li>
            ))}
          </ul>
          {acumulado.length === 0 && <Vacio>No hay dependencias registradas.</Vacio>}
        </Tarjeta>
      </div>
    </div>
  );
}

function hoy() {
  return new Date().toISOString().slice(0, 10);
}
