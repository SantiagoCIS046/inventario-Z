import { useMemo, useState } from "react";
import { CheckCircle2, ExternalLink, FileUp, ScanLine, Save, AlertTriangle } from "lucide-react";
import { API_URL, enviarFormulario, formatearMoneda } from "../api.js";
import { Mensaje } from "./ui.jsx";

// Módulo de Entradas: elegir dependencia, subir el PDF (cada página es una factura),
// revisar el borrador de cada página y guardarla. Sus productos entran al inventario de la dependencia.

export function bytesDeBase64(base64) {
  const binario = atob(base64);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
  return bytes;
}

// Una página solo se muestra con sus productos si la lectura es confiable:
// encabezado completo, líneas que cuadran y suma igual al subtotal del PDF.
function motivosNoConfiable(factura) {
  const motivos = [];
  if (!factura.encabezado.numero_factura) motivos.push("No se leyó el número de factura.");
  if (!factura.encabezado.fecha) motivos.push("No se leyó la fecha de la factura.");
  if (factura.lineas.length === 0) motivos.push("No se reconocieron productos en la página.");
  const sinCuadrar = factura.lineas.filter((l) => !l.cuadra).length;
  if (sinCuadrar > 0) motivos.push(`${sinCuadrar} línea(s) no cuadran con el PDF: revíselas y corrija la cantidad o el costo.`);
  if (factura.subtotal_leido != null) {
    const suma = factura.lineas.reduce((s, l) => s + (Number(l.total) || 0), 0);
    if (Math.abs(suma - Number(factura.subtotal_leido)) > 1) {
      motivos.push("La suma de los productos no coincide con el subtotal del PDF.");
    }
  }
  return motivos;
}

export function borradorDesde(factura) {
  const motivos = motivosNoConfiable(factura);
  return {
    motivos,
    extraccionCorrecta: motivos.length === 0,
    pagina: factura.pagina,
    pdfBase64: factura.pdf_base64,
    nombreLeido: factura.encabezado.proveedor_nombre_leido,
    nitLeido: factura.encabezado.nit_leido,
    cabecera: {
      proveedor_id: factura.encabezado.proveedor_id ?? "",
      numero_factura: factura.encabezado.numero_factura ?? "",
      fecha: factura.encabezado.fecha ?? "",
    },
    lineas: factura.lineas.map((l) => ({
      descripcion: l.descripcion,
      dependencia_id: l.dependencia_id ?? "",
      producto_id: l.producto_id ?? "",
      cantidad: l.cantidad ?? "",
      costo_unitario: l.costo_unitario ?? "",
      // Total que dice el PDF por la línea; sirve de referencia para revisar la captura.
      referencia: l.base ?? l.total,
    })),
    subtotalLeido: factura.subtotal_leido,
    advertencias: factura.advertencias,
    guardada: false,
    resultado: null,
  };
}

// Una línea cuadra si cantidad × costo coincide con el total de referencia del PDF.
export function cuadraLinea(l) {
  if (l.referencia == null || l.referencia === "") return true;
  const calculado = (Number(l.cantidad) || 0) * (Number(l.costo_unitario) || 0);
  const referencia = Number(l.referencia);
  return Math.abs(calculado - referencia) <= Math.max(1, Math.abs(referencia) * 0.002);
}

const CLASE_CAMPO =
  "w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm shadow-sm focus:border-azul focus:outline-none focus:ring-2 focus:ring-azul/20";

function Paso({ numero, texto, activo, completo }) {
  return (
    <li className="flex items-center gap-2">
      <span
        className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
          completo ? "bg-ok-texto text-white" : activo ? "bg-azul text-white" : "bg-gray-200 text-gray-500"
        }`}
      >
        {completo ? <CheckCircle2 size={14} /> : numero}
      </span>
      <span className={`text-sm ${activo || completo ? "font-medium text-gray-800" : "text-gray-400"}`}>{texto}</span>
    </li>
  );
}

export default function EscanearFactura({ proveedores, productos, dependencias, onGuardado }) {
  const [dependenciaId, setDependenciaId] = useState("");
  const [archivo, setArchivo] = useState(null);
  const [leyendo, setLeyendo] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [borradores, setBorradores] = useState([]);
  const [activo, setActivo] = useState(0);
  const [error, setError] = useState("");

  const productosArea = useMemo(
    () => productos.filter((p) => String(p.dependencia_id) === String(dependenciaId)),
    [productos, dependenciaId]
  );
  const nombreDependencia = dependencias.find((d) => String(d.id) === String(dependenciaId))?.nombre ?? "";
  const borrador = borradores[activo];

  const pasoActual = !dependenciaId ? 1 : !borradores.length ? 2 : 3;

  function actualizar(indice, cambios) {
    setBorradores((previos) => previos.map((b, i) => (i === indice ? { ...b, ...cambios } : b)));
  }

  async function escanear(evento) {
    evento.preventDefault();
    if (!dependenciaId || !archivo) return;
    setLeyendo(true);
    setError("");
    try {
      const formulario = new FormData();
      formulario.append("dependencia_id", dependenciaId);
      formulario.append("archivo", archivo);
      const datos = await enviarFormulario("/api/facturas/escanear", formulario);
      setBorradores(datos.facturas.map(borradorDesde));
      setActivo(0);
    } catch (e) {
      setError(e.message);
      setBorradores([]);
    } finally {
      setLeyendo(false);
    }
  }

  function cambiarLinea(indice, campo, valor) {
    const lineas = borrador.lineas.map((l, i) => (i === indice ? { ...l, [campo]: valor } : l));
    actualizar(activo, { lineas });
  }

  function quitarLinea(indice) {
    actualizar(activo, { lineas: borrador.lineas.filter((_, i) => i !== indice) });
  }

  const listo =
    borrador &&
    borrador.cabecera.proveedor_id &&
    borrador.cabecera.numero_factura.trim() &&
    borrador.cabecera.fecha &&
    borrador.lineas.length > 0 &&
    borrador.lineas.every((l) => l.producto_id && Number(l.cantidad) > 0 && Number(l.costo_unitario) >= 0 && cuadraLinea(l));

  async function guardar() {
    setGuardando(true);
    setError("");
    try {
      const factura = {
        numero_factura: borrador.cabecera.numero_factura.trim(),
        proveedor_id: Number(borrador.cabecera.proveedor_id),
        fecha: borrador.cabecera.fecha,
        lineas: borrador.lineas.map((l) => ({
          producto_id: Number(l.producto_id),
          dependencia_id: Number(dependenciaId),
          cantidad: Number(l.cantidad),
          costo_unitario: Number(l.costo_unitario),
        })),
      };
      const pdf = new File([bytesDeBase64(borrador.pdfBase64)], `factura-pagina-${borrador.pagina}.pdf`, {
        type: "application/pdf",
      });
      const formulario = new FormData();
      formulario.append("datos", JSON.stringify(factura));
      formulario.append("archivo", pdf);
      const respuesta = await enviarFormulario("/api/facturas/con-soporte", formulario);
      actualizar(activo, { guardada: true, resultado: respuesta });
      onGuardado?.();
    } catch (e) {
      setError(e.message);
    } finally {
      setGuardando(false);
    }
  }

  const totalLineas = borrador
    ? borrador.lineas.reduce((suma, l) => suma + (Number(l.cantidad) || 0) * (Number(l.costo_unitario) || 0), 0)
    : 0;

  return (
    <section className="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-gray-200">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-200 px-5 py-4">
        <div>
          <h2 className="text-base font-semibold text-gray-900">Escanear factura</h2>
          <p className="text-xs text-gray-500">Suba el PDF del proveedor. Cada página se revisa como una factura.</p>
        </div>
        <ol className="flex flex-wrap items-center gap-4">
          <Paso numero={1} texto="Dependencia" activo={pasoActual === 1} completo={pasoActual > 1} />
          <Paso numero={2} texto="Subir PDF" activo={pasoActual === 2} completo={pasoActual > 2} />
          <Paso numero={3} texto="Revisar y guardar" activo={pasoActual === 3} completo={false} />
        </ol>
      </div>

      <div className="grid gap-4 p-5 md:grid-cols-[260px_1fr_auto] md:items-end">
        <label className="flex flex-col gap-1.5 text-xs font-medium text-gray-600">
          Dependencia que recibe
          <select
            className={CLASE_CAMPO}
            value={dependenciaId}
            onChange={(e) => {
              setDependenciaId(e.target.value);
              setBorradores([]);
            }}
          >
            <option value="">Elija una dependencia…</option>
            {dependencias.map((d) => (
              <option key={d.id} value={d.id}>{d.nombre}</option>
            ))}
          </select>
        </label>

        <label
          className={`flex cursor-pointer items-center gap-3 rounded-lg border-2 border-dashed px-4 py-3 transition ${
            archivo ? "border-azul bg-cabecera/40" : "border-gray-300 hover:border-azul hover:bg-slate-50"
          }`}
        >
          <FileUp size={22} className="text-azul" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-gray-800">{archivo ? archivo.name : "Seleccione el PDF de la factura"}</span>
            <span className="block text-xs text-gray-500">{archivo ? `${(archivo.size / 1024 / 1024).toFixed(1)} MB` : "Máximo 20 MB · una factura por página"}</span>
          </span>
          <input type="file" accept="application/pdf,.pdf" className="sr-only" onChange={(e) => setArchivo(e.target.files?.[0] ?? null)} />
        </label>

        <button
          type="button"
          onClick={escanear}
          disabled={!dependenciaId || !archivo || leyendo}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-azul px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ScanLine size={16} /> {leyendo ? "Leyendo factura…" : "Escanear"}
        </button>
      </div>

      <div className="px-5">
        <Mensaje>{error}</Mensaje>
      </div>

      {!borradores.length && !leyendo && (
        <p className="px-5 pb-6 text-center text-sm text-gray-400">
          {dependenciaId ? "Suba un PDF y presione Escanear para ver las facturas leídas." : "Elija primero la dependencia que recibe la mercancía."}
        </p>
      )}

      {borradores.length > 0 && (
        <div className="space-y-5 border-t border-gray-200 bg-slate-50/60 p-5">
          <div className="flex flex-wrap gap-2">
            {borradores.map((b, i) => (
              <button
                key={b.pagina}
                type="button"
                onClick={() => setActivo(i)}
                className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm transition ${
                  i === activo ? "border-azul bg-azul text-white shadow-sm" : "border-gray-300 bg-white text-gray-700 hover:border-azul"
                }`}
              >
                Página {b.pagina}
                {b.cabecera.numero_factura && <span className="opacity-80">· {b.cabecera.numero_factura}</span>}
                {b.guardada && <CheckCircle2 size={14} className={i === activo ? "text-white" : "text-ok-texto"} />}
              </button>
            ))}
          </div>

          {borrador.guardada && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-ok px-4 py-3 text-sm text-ok-texto">
              <span className="flex items-center gap-2 font-medium">
                <CheckCircle2 size={18} />
                Factura {borrador.resultado.numero_factura} guardada: {borrador.resultado.lineas.length} producto(s) en {nombreDependencia}.
              </span>
              <a
                className="inline-flex items-center gap-1 font-medium underline"
                href={`${API_URL}/api/facturas/soportes/${borrador.resultado.soporte_id}`}
                target="_blank"
                rel="noreferrer"
              >
                Ver PDF <ExternalLink size={14} />
              </a>
            </div>
          )}

          {borrador.advertencias.length > 0 && (
            <div className="space-y-2">
              {borrador.advertencias.map((texto) => (
                <p key={texto} className="flex items-start gap-2 rounded-lg bg-alerta px-4 py-2.5 text-sm text-alerta-texto">
                  <AlertTriangle size={16} className="mt-0.5 shrink-0" /> {texto}
                </p>
              ))}
            </div>
          )}

          <div className="grid gap-4 rounded-xl bg-white p-4 ring-1 ring-gray-200 md:grid-cols-3">
            <label className="flex flex-col gap-1.5 text-xs font-medium text-gray-600">
              Proveedor
              <select
                className={CLASE_CAMPO}
                value={borrador.cabecera.proveedor_id}
                onChange={(e) => actualizar(activo, { cabecera: { ...borrador.cabecera, proveedor_id: e.target.value } })}
              >
                <option value="">Elija el proveedor…</option>
                {proveedores.map((p) => (
                  <option key={p.id} value={p.id}>{p.nombre}</option>
                ))}
              </select>
              <span className="font-normal text-gray-500">
                Leído del PDF: {borrador.nombreLeido ?? "—"}
                {borrador.nitLeido ? ` · NIT ${borrador.nitLeido}` : ""}
              </span>
            </label>
            <label className="flex flex-col gap-1.5 text-xs font-medium text-gray-600">
              Número de factura
              <input
                className={CLASE_CAMPO}
                value={borrador.cabecera.numero_factura}
                onChange={(e) => actualizar(activo, { cabecera: { ...borrador.cabecera, numero_factura: e.target.value } })}
              />
            </label>
            <label className="flex flex-col gap-1.5 text-xs font-medium text-gray-600">
              Fecha de factura
              <input
                type="date"
                className={CLASE_CAMPO}
                value={borrador.cabecera.fecha}
                onChange={(e) => actualizar(activo, { cabecera: { ...borrador.cabecera, fecha: e.target.value } })}
              />
            </label>
          </div>

          {borrador.motivos.length > 0 && (
            <div className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
              <p className="flex items-center gap-2 font-semibold">
                <AlertTriangle size={16} /> Revise esta página antes de guardar
              </p>
              <ul className="mt-1 list-disc pl-6">
                {borrador.motivos.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </div>
          )}

          {borrador.lineas.length === 0 ? (
            <p className="rounded-lg bg-white px-4 py-8 text-center text-sm text-gray-500 ring-1 ring-gray-200">
              Esta página no tiene líneas reconocidas.
            </p>
          ) : (
            <div className="overflow-hidden rounded-xl bg-white ring-1 ring-gray-200">
              <div className="max-h-[65vh] overflow-auto">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 z-10 bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                    <tr>
                      <th className="px-3 py-2.5 text-left font-semibold">Descripción leída</th>
                      <th className="px-3 py-2.5 text-left font-semibold">Producto de {nombreDependencia || "la dependencia"}</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Cantidad</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Costo unit.</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Total</th>
                      <th className="px-3 py-2.5 text-left font-semibold">Revisión</th>
                      <th className="px-3 py-2.5" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {borrador.lineas.map((l, i) => {
                      const sinProducto = !l.producto_id;
                      const sinCuadrar = !cuadraLinea(l);
                      const total = (Number(l.cantidad) || 0) * (Number(l.costo_unitario) || 0);
                      return (
                        <tr key={i} className={sinProducto || sinCuadrar ? "bg-amber-50/70" : "hover:bg-slate-50"}>
                          <td className="px-3 py-2 text-gray-700">{l.descripcion}</td>
                          <td className="px-3 py-2">
                            <select className={CLASE_CAMPO} value={l.producto_id} onChange={(e) => cambiarLinea(i, "producto_id", e.target.value)}>
                              <option value="">Elija producto…</option>
                              {productosArea.map((p) => (
                                <option key={p.id} value={p.id}>{p.nombre}</option>
                              ))}
                            </select>
                          </td>
                          <td className="px-3 py-2">
                            <input type="number" min="0" step="any" className={`${CLASE_CAMPO} text-right tabular-nums`} value={l.cantidad}
                              onChange={(e) => cambiarLinea(i, "cantidad", e.target.value)} />
                          </td>
                          <td className="px-3 py-2">
                            <input type="number" min="0" step="any" className={`${CLASE_CAMPO} text-right tabular-nums`} value={l.costo_unitario}
                              onChange={(e) => cambiarLinea(i, "costo_unitario", e.target.value)} />
                          </td>
                          <td className="px-3 py-2 text-right font-medium tabular-nums text-gray-900">{formatearMoneda(total)}</td>
                          <td className="px-3 py-2 text-xs">
                            {sinProducto && <span className="rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-800">Sin producto</span>}
                            {sinCuadrar && (
                              <span className="mt-1 block rounded-full bg-amber-100 px-2 py-0.5 text-amber-800">
                                No cuadra · PDF {formatearMoneda(l.referencia)}
                              </span>
                            )}
                            {!sinProducto && !sinCuadrar && <span className="rounded-full bg-ok px-2 py-0.5 font-medium text-ok-texto">OK</span>}
                          </td>
                          <td className="px-3 py-2">
                            <button type="button" className="text-xs text-gray-400 hover:text-alerta-texto" onClick={() => quitarLinea(i)}>Quitar</button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-x-6 gap-y-1 border-t border-gray-200 bg-gray-50 px-4 py-3 text-sm">
                {borrador.subtotalLeido != null && (
                  <span className="text-gray-500">Subtotal del PDF {formatearMoneda(borrador.subtotalLeido)}</span>
                )}
                <span className="text-gray-700">
                  Total de la factura <strong className="text-base tabular-nums text-gray-900">{formatearMoneda(totalLineas)}</strong>
                </span>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-gray-500">
              {!listo && !borrador.guardada && borrador.lineas.length > 0
                ? "Complete proveedor, número, fecha y el producto de cada línea para guardar."
                : "Al guardar, los productos suman al inventario de la dependencia."}
            </p>
            <button
              type="button"
              disabled={!listo || guardando || borrador.guardada}
              onClick={guardar}
              className="inline-flex items-center gap-2 rounded-lg bg-azul px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Save size={16} />
              {borrador.guardada ? "Factura guardada" : guardando ? "Guardando…" : "Guardar factura e ingresar al inventario"}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
