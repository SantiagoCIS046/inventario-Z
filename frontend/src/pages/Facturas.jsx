import { useEffect, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { API_URL, api, formatearMoneda, formatearNumero } from "../api.js";
import EscanearFactura from "../components/EscanearFactura.jsx";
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
  const disponibles = cabecera.proveedor_id && cabecera.dependencia_id
    ? productos.filter(
        (p) =>
          String(p.proveedor_id) === String(cabecera.proveedor_id) &&
          String(p.dependencia_id) === String(cabecera.dependencia_id)
      )
    : [];

  const total = lineas.reduce(
    (suma, l) => suma + (Number(l.cantidad) || 0) * (Number(l.costo_unitario) || 0),
    0
  );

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

  const valorTotalFacturas = facturas.reduce(
    (suma, f) => suma + (Number(f.cantidad) || 0) * (Number(f.costo_unitario) || 0),
    0
  );

  return (
    <div className="space-y-4">
      <TituloModulo>2. Facturas (Entradas)</TituloModulo>
      <EscanearFactura
        proveedores={proveedores}
        productos={productos}
        dependencias={dependencias}
        onGuardado={cargar}
      />

      <Tarjeta titulo="Registrar factura manualmente">
        <p className="mb-4 text-xs text-gray-500">
          Si el producto tiene unidades en negativo, la factura las liquida primero y solo el
          remanente entra al stock facturado.
        </p>
        <form onSubmit={enviar} className="space-y-4">
          <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-6">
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

          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className={claseTh}>Producto</th>
                  <th className={claseTh}>Dependencia</th>
                  <th className={`${claseTh} text-right`}>Negativos</th>
                  <th className={`${claseTh} text-right`}>Cantidad</th>
                  <th className={`${claseTh} text-right`}>Costo unitario</th>
                  <th className={`${claseTh} text-right`}>Subtotal</th>
                  <th className={claseTh}></th>
                </tr>
              </thead>
              <tbody>
                {lineas.map((linea, i) => {
                  const producto = porId.get(String(linea.producto_id));
                  return (
                    <tr key={i} className="odd:bg-white even:bg-zebra">
                      <td className={claseTd}>
                        <select
                          className={`${claseInput} w-full`}
                          value={linea.producto_id}
                          disabled={!cabecera.proveedor_id || !cabecera.dependencia_id}
                          onChange={(e) => elegirProducto(i, e.target.value)}
                        >
                          <option value="">Seleccionar…</option>
                          {disponibles.map((p) => (
                            <option key={p.id} value={p.id}>{p.nombre}</option>
                          ))}
                        </select>
                      </td>
                      <td className={`${claseTd} text-xs text-gray-600`}>
                        {producto ? nombreDependencia(producto.dependencia_id) : "—"}
                      </td>
                      <td className={`${claseTd} ${claseNum} ${Number(producto?.cantidad_negativos) > 0 ? "font-semibold text-amber-700" : "text-gray-400"}`}>
                        {producto ? formatearNumero(producto.cantidad_negativos) : "—"}
                      </td>
                      <td className={claseTd}>
                        <input
                          type="number"
                          min="0.001"
                          step="0.001"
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
                          className={`${claseInput} w-32 text-right`}
                          value={linea.costo_unitario}
                          onChange={(e) => cambiarLinea(i, "costo_unitario", e.target.value)}
                        />
                      </td>
                      <td className={`${claseTd} ${claseNum}`}>
                        {formatearMoneda((Number(linea.cantidad) || 0) * (Number(linea.costo_unitario) || 0))}
                      </td>
                      <td className={claseTd}>
                        {lineas.length > 1 && (
                          <button
                            type="button"
                            className="text-gray-400 hover:text-alerta-texto"
                            onClick={() => setLineas(lineas.filter((_, j) => j !== i))}
                            aria-label="Quitar línea"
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

          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={claseBoton} onClick={() => setLineas([...lineas, { ...LINEA_VACIA }])}>
              <Plus size={16} /> Agregar línea
            </button>
            <span className="ml-auto text-sm">
              Total factura: <strong className="tabular-nums">{formatearMoneda(total)}</strong>
            </span>
            <button type="submit" className={clasePrimario} disabled={enviando}>
              Registrar factura
            </button>
          </div>
        </form>

        <div className="mt-3">
          <Mensaje>{error}</Mensaje>
        </div>

        {resultado && (
          <div className="mt-3 rounded bg-ok px-3 py-2 text-sm text-ok-texto">
            <p className="font-semibold">Factura {resultado.numero_factura} registrada.</p>
            <ul className="mt-1 space-y-0.5 text-xs">
              {resultado.lineas.map((l) => (
                <li key={l.producto_id}>
                  {l.nombre}: {formatearNumero(l.cantidad)} facturadas
                  {Number(l.negativos_cruzados) > 0 && (
                    <> — se cruzaron {formatearNumero(l.negativos_cruzados)} en negativo</>
                  )}
                  , ingresan {formatearNumero(l.ingresa_a_stock)} al stock
                  (quedan {formatearNumero(l.cantidad_negativos)} en negativo).
                </li>
              ))}
            </ul>
          </div>
        )}
      </Tarjeta>

      <Tarjeta titulo="Facturas registradas">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className={claseTh}>Factura</th>
                <th className={claseTh}>Fecha</th>
                <th className={claseTh}>Producto</th>
                <th className={`${claseTh} text-right`}>Cantidad</th>
                <th className={`${claseTh} text-right`}>Costo unit.</th>
                <th className={`${claseTh} text-right`}>Valor total</th>
                <th className={`${claseTh} text-right`}>Negativos cruzados</th>
                <th className={claseTh}>PDF</th>
              </tr>
            </thead>
            <tbody>
              {facturas.map((f) => (
                <tr key={f.id} className="odd:bg-white even:bg-zebra">
                  <td className={`${claseTd} font-medium`}>{f.numero_factura}</td>
                  <td className={claseTd}>{f.fecha}</td>
                  <td className={claseTd}>{f.producto}</td>
                  <td className={`${claseTd} ${claseNum}`}>{formatearNumero(f.cantidad)}</td>
                  <td className={`${claseTd} ${claseNum}`}>{formatearMoneda(f.costo_unitario)}</td>
                  <td className={`${claseTd} ${claseNum} font-medium`}>{formatearMoneda((Number(f.cantidad) || 0) * (Number(f.costo_unitario) || 0))}</td>
                  <td className={`${claseTd} ${claseNum} ${Number(f.negativos_cruzados) > 0 ? "font-semibold text-amber-700" : "text-gray-400"}`}>
                    {formatearNumero(f.negativos_cruzados)}
                  </td>
                  <td className={claseTd}>
                    {f.soporte_id ? (
                      <a className="text-azul underline" href={`${API_URL}/api/facturas/soportes/${f.soporte_id}`} target="_blank" rel="noreferrer">Ver</a>
                    ) : (
                      <span className="text-gray-400">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
            {facturas.length > 0 && (
              <tfoot>
                <tr className="bg-cabecera font-semibold">
                  <td className={claseTd} colSpan={5}>Valor total de las entradas listadas</td>
                  <td className={`${claseTd} ${claseNum}`}>{formatearMoneda(valorTotalFacturas)}</td>
                  <td className={claseTd} colSpan={2}></td>
                </tr>
              </tfoot>
            )}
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
