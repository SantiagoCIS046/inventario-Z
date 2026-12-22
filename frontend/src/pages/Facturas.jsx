import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Plus, Trash2 } from "lucide-react";
import { api, formatearNumero } from "../api.js";
import {
  Campo,
  Mensaje,
  Tarjeta,
  TituloModulo,
  Vacio,
  claseBoton,
  claseInput,
  claseNum,
  claseTd,
  claseTh,
  clasePrimario,
} from "../components/ui.jsx";

const LINEA_VACIA = { producto_id: "", cantidad: "", costo_unitario: "" };
const CABECERA_VACIA = { numero_factura: "", proveedor_id: "", dependencia_id: "", fecha: hoy(), pedido_id: "" };

// Mismo criterio que en Conteo Mensual: el negativo pendiente se ve en ámbar; cero, en gris.
function Negativos({ valor }) {
  if (valor === null || valor === undefined || valor === "") {
    return <span className="text-gray-500">—</span>;
  }
  if (Number(valor) > 0) {
    return (
      <span className="inline-block rounded bg-amber-100 px-1.5 font-semibold text-amber-800 tabular-nums">
        {formatearNumero(valor)}
      </span>
    );
  }
  return <span className="tabular-nums text-gray-500">0</span>;
}

export default function Facturas() {
  const [proveedores, setProveedores] = useState([]);
  const [productos, setProductos] = useState([]);
  const [pedidos, setPedidos] = useState([]);
  const [facturas, setFacturas] = useState([]);
  const [dependencias, setDependencias] = useState([]);
  const [cabecera, setCabecera] = useState(CABECERA_VACIA);
  const [lineas, setLineas] = useState([{ ...LINEA_VACIA }]);
  const [resultado, setResultado] = useState(null);
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function cargar() {
    try {
      const [prov, prod, ped, fact, deps] = await Promise.all([
        api.get("/api/proveedores"),
        api.get("/api/productos"),
        api.get("/api/pedidos?estado=VERIFICADO_CONTRATO"),
        api.get("/api/facturas"),
        api.get("/api/dependencias"),
      ]);
      setProveedores(prov);
      setProductos(prod);
      setPedidos(ped);
      setFacturas(fact);
      setDependencias(deps);
    } catch (e) {
      setError(e.message);
    }
  }

  useEffect(() => {
    cargar();
  }, []);

  const porId = useMemo(() => new Map(productos.map((p) => [String(p.id), p])), [productos]);
  const nombreDependencia = useMemo(() => {
    const mapa = new Map(dependencias.map((d) => [d.id, d.nombre]));
    return (id) => mapa.get(id) ?? "—";
  }, [dependencias]);

  // Solo los materiales del proveedor y de la dependencia elegidos: el catálogo de cada área es exclusivo.
  const puedeElegir = Boolean(cabecera.proveedor_id && cabecera.dependencia_id);
  const disponibles = puedeElegir
    ? productos.filter(
        (p) =>
          String(p.proveedor_id) === String(cabecera.proveedor_id) &&
          String(p.dependencia_id) === String(cabecera.dependencia_id)
      )
    : [];

  function cambiarLinea(indice, campo, valor) {
    setLineas(lineas.map((l, i) => (i === indice ? { ...l, [campo]: valor } : l)));
  }

  // Al elegir el producto se propone su costo promedio como costo de la factura.
  function elegirProducto(indice, productoId) {
    const producto = porId.get(String(productoId));
    setLineas(
      lineas.map((l, i) =>
        i === indice
          ? { ...l, producto_id: productoId, costo_unitario: l.costo_unitario || producto?.costo_promedio || "" }
          : l
      )
    );
  }

  async function enviar(evento) {
    evento.preventDefault();
    setError("");
    setResultado(null);
    setEnviando(true);
    try {
      const datos = await api.post("/api/facturas", {
        numero_factura: cabecera.numero_factura,
        proveedor_id: Number(cabecera.proveedor_id),
        fecha: cabecera.fecha || null,
        pedido_id: cabecera.pedido_id ? Number(cabecera.pedido_id) : null,
        lineas: lineas
          .filter((l) => l.producto_id && l.cantidad)
          .map((l) => ({
            producto_id: Number(l.producto_id),
            dependencia_id: porId.get(String(l.producto_id)).dependencia_id,
            cantidad: Number(l.cantidad),
            costo_unitario: Number(l.costo_unitario),
          })),
      });
      setResultado(datos);
      setCabecera(CABECERA_VACIA);
      setLineas([{ ...LINEA_VACIA }]);
      await cargar();
    } catch (e) {
      setError(e.message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="space-y-4">
      <TituloModulo>2. Facturas (Entradas)</TituloModulo>

      <Tarjeta titulo="Registrar factura del proveedor">
        <p className="mb-4 rounded bg-cabecera/50 px-3 py-2 text-xs text-gray-700">
          Si el producto tiene unidades en negativo, la factura las liquida primero y solo el
          remanente entra al stock facturado.
        </p>

        <form onSubmit={enviar} className="space-y-4">
          <div className="grid gap-3 rounded border border-gray-200 bg-zebra p-3 md:grid-cols-3 xl:grid-cols-6">
            <Campo etiqueta="Número de factura">
              <input
                className={claseInput}
                required
                value={cabecera.numero_factura}
                onChange={(e) => setCabecera({ ...cabecera, numero_factura: e.target.value })}
              />
            </Campo>
            <Campo etiqueta="Proveedor">
              <select
                className={claseInput}
                required
                value={cabecera.proveedor_id}
                onChange={(e) => {
                  setCabecera({ ...cabecera, proveedor_id: e.target.value, pedido_id: "" });
                  setLineas([{ ...LINEA_VACIA }]);
                }}
              >
                <option value="">Seleccionar…</option>
                {proveedores.map((p) => (
                  <option key={p.id} value={p.id}>{p.nombre}</option>
                ))}
              </select>
            </Campo>
            <Campo etiqueta="Dependencia destino">
              <select
                className={claseInput}
                required
                value={cabecera.dependencia_id}
                onChange={(e) => {
                  setCabecera({ ...cabecera, dependencia_id: e.target.value });
                  setLineas([{ ...LINEA_VACIA }]);
                }}
              >
                <option value="">Seleccionar…</option>
                {dependencias.map((d) => (
                  <option key={d.id} value={d.id}>{d.nombre}</option>
                ))}
              </select>
            </Campo>
            <Campo etiqueta="Fecha">
              <input
                type="date"
                className={claseInput}
                value={cabecera.fecha}
                onChange={(e) => setCabecera({ ...cabecera, fecha: e.target.value })}
              />
            </Campo>
            <Campo etiqueta="Pedido verificado (opcional)">
              <select
                className={claseInput}
                value={cabecera.pedido_id}
                onChange={(e) => setCabecera({ ...cabecera, pedido_id: e.target.value })}
              >
                <option value="">Sin pedido</option>
                {pedidos
                  .filter((p) => !cabecera.proveedor_id || String(p.proveedor_id) === String(cabecera.proveedor_id))
                  .map((p) => (
                    <option key={p.id} value={p.id}>{p.numero_orden}</option>
                  ))}
              </select>
            </Campo>
          </div>

          <div className="overflow-x-auto rounded border border-gray-200">
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className={claseTh}>Producto</th>
                  <th className={claseTh}>Dependencia</th>
                  <th className={`${claseTh} text-right`}>Negativos</th>
                  <th className={`${claseTh} text-right`}>Cantidad</th>
                  <th className={`${claseTh} text-right`}>Costo unitario</th>
                  <th className={claseTh}>
                    <span className="sr-only">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {lineas.map((linea, i) => {
                  const producto = porId.get(String(linea.producto_id));
                  return (
                    <tr key={i} className="odd:bg-white even:bg-zebra hover:bg-blue-50/60">
                      <td className={claseTd}>
                        <select
                          className={`${claseInput} w-full min-w-[14rem]`}
                          aria-label={`Producto de la línea ${i + 1}`}
                          value={linea.producto_id}
                          disabled={!puedeElegir}
                          onChange={(e) => elegirProducto(i, e.target.value)}
                        >
                          <option value="">
                            {puedeElegir ? "Seleccionar…" : "Elige proveedor y dependencia"}
                          </option>
                          {disponibles.map((p) => (
                            <option key={p.id} value={p.id}>{p.nombre}</option>
                          ))}
                        </select>
                        {puedeElegir && disponibles.length === 0 && (
                          <p className="mt-1 text-xs text-gray-600">
                            Este proveedor no tiene materiales para esa dependencia.
                          </p>
                        )}
                      </td>
                      <td className={`${claseTd} text-xs text-gray-600`}>
                        {producto ? nombreDependencia(producto.dependencia_id) : "—"}
                      </td>
                      <td className={`${claseTd} ${claseNum}`}>
                        <Negativos valor={producto?.cantidad_negativos} />
                      </td>
                      <td className={claseTd}>
                        <input
                          type="number"
                          min="0.001"
                          step="0.001"
                          aria-label={`Cantidad de la línea ${i + 1}`}
                          className={`${claseInput} w-28 text-right`}
                          value={linea.cantidad}
                          onChange={(e) => cambiarLinea(i, "cantidad", e.target.value)}
                        />
                      </td>
                      <td className={claseTd}>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          aria-label={`Costo unitario de la línea ${i + 1}`}
                          className={`${claseInput} w-32 text-right`}
                          value={linea.costo_unitario}
                          onChange={(e) => cambiarLinea(i, "costo_unitario", e.target.value)}
                        />
                      </td>
                      <td className={`${claseTd} text-center`}>
                        {lineas.length > 1 && (
                          <button
                            type="button"
                            className="text-gray-500 hover:text-alerta-texto"
                            onClick={() => setLineas(lineas.filter((_, j) => j !== i))}
                            aria-label={`Quitar la línea ${i + 1}`}
                          >
                            <Trash2 size={16} />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center gap-3 border-t border-gray-200 pt-3">
            <button type="button" className={claseBoton} onClick={() => setLineas([...lineas, { ...LINEA_VACIA }])}>
              <Plus size={16} /> Agregar línea
            </button>
            <button type="submit" className={`${clasePrimario} ml-auto`} disabled={enviando}>
              Registrar factura
            </button>
          </div>
        </form>

        <div className="mt-3">
          <Mensaje>{error}</Mensaje>
        </div>

        {resultado && (
          <section className="mt-4 rounded-lg bg-ok p-4 text-ok-texto">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <CheckCircle2 size={16} /> Factura {resultado.numero_factura} registrada
            </p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="text-xs font-medium">
                    <th className="border-b border-ok-texto/30 py-1.5 pr-4 text-left">Producto</th>
                    <th className="border-b border-ok-texto/30 px-4 py-1.5 text-right">Facturadas</th>
                    <th className="border-b border-ok-texto/30 px-4 py-1.5 text-right">Negativos cruzados</th>
                    <th className="border-b border-ok-texto/30 py-1.5 pl-4 text-right">Quedan en negativo</th>
                  </tr>
                </thead>
                <tbody>
                  {resultado.lineas.map((l) => (
                    <tr key={l.producto_id}>
                      <td className="py-1.5 pr-4 text-gray-900">{l.nombre}</td>
                      <td className="px-4 py-1.5 text-right tabular-nums text-gray-900">
                        {formatearNumero(l.cantidad)}
                      </td>
                      <td className="px-4 py-1.5 text-right">
                        <Negativos valor={l.negativos_cruzados} />
                      </td>
                      <td className="py-1.5 pl-4 text-right">
                        <Negativos valor={l.cantidad_negativos} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </Tarjeta>

      <Tarjeta
        titulo="Facturas registradas"
        acciones={
          <span className="text-xs text-gray-600 tabular-nums">
            {facturas.length} {facturas.length === 1 ? "línea" : "líneas"}
          </span>
        }
      >
        <div className="overflow-x-auto rounded border border-gray-200">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className={claseTh}>Factura</th>
                <th className={claseTh}>Fecha</th>
                <th className={claseTh}>Producto</th>
                <th className={`${claseTh} text-right`}>Cantidad</th>
                <th className={`${claseTh} text-right`}>Negativos cruzados</th>
              </tr>
            </thead>
            <tbody>
              {facturas.map((f) => (
                <tr key={f.id} className="odd:bg-white even:bg-zebra hover:bg-blue-50/60">
                  <td className={`${claseTd} font-medium`}>{f.numero_factura}</td>
                  <td className={`${claseTd} tabular-nums`}>{f.fecha}</td>
                  <td className={claseTd}>{f.producto}</td>
                  <td className={`${claseTd} ${claseNum}`}>{formatearNumero(f.cantidad)}</td>
                  <td className={`${claseTd} ${claseNum}`}>
                    <Negativos valor={f.negativos_cruzados} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {facturas.length === 0 && <Vacio>Todavía no hay facturas registradas.</Vacio>}
      </Tarjeta>
    </div>
  );
}

function hoy() {
  return new Date().toISOString().slice(0, 10);
}
