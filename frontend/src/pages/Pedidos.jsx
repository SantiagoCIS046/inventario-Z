import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Plus, Send, Trash2 } from "lucide-react";
import { api, formatearMoneda, formatearNumero } from "../api.js";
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

// Estados de la especificación. Los valores internos se conservan; solo cambia el texto que se ve.
const ESTILO_ESTADO = {
  ACUMULANDO: "bg-gray-100 text-gray-600",
  PENDIENTE: "bg-blue-100 text-blue-800",
  VERIFICADO_CONTRATO: "bg-ok text-ok-texto",
  FACTURADO: "bg-gray-200 text-gray-700",
};
const TEXTO_ESTADO = {
  ACUMULANDO: "Acumulando",
  PENDIENTE: "Pendiente de entrega",
  VERIFICADO_CONTRATO: "Verificado vs. contrato",
  FACTURADO: "Facturado",
};

const LINEA_VACIA = { producto_id: "", cantidad: "" };

export default function Pedidos() {
  const [proveedores, setProveedores] = useState([]);
  const [dependencias, setDependencias] = useState([]);
  const [productos, setProductos] = useState([]);
  const [precios, setPrecios] = useState([]);
  const [pedidos, setPedidos] = useState([]);
  const [acumulacion, setAcumulacion] = useState([]);
  const [proveedorId, setProveedorId] = useState("");
  const [dependenciaId, setDependenciaId] = useState("");
  const [lineas, setLineas] = useState([{ ...LINEA_VACIA }]);
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");

  async function cargar() {
    try {
      const [prov, deps, prod, prec, peds, bolsa] = await Promise.all([
        api.get("/api/proveedores"),
        api.get("/api/dependencias"),
        api.get("/api/productos"),
        api.get("/api/precios"),
        api.get("/api/pedidos"),
        api.get("/api/acumulacion"),
      ]);
      setProveedores(prov);
      setDependencias(deps);
      setProductos(prod);
      setPrecios(prec);
      setPedidos(peds);
      setAcumulacion(bolsa);
    } catch (e) {
      setError(e.message);
    }
  }

  useEffect(() => {
    cargar();
  }, []);

  // Costo pactado en contrato para cada par producto-proveedor.
  const pactado = useMemo(
    () => new Map(precios.map((p) => [`${p.producto_id}-${p.proveedor_id}`, Number(p.costo_unitario)])),
    [precios]
  );

  // Solo materiales del proveedor elegido y, si se filtra, de la dependencia elegida.
  const disponibles = proveedorId
    ? productos.filter(
        (p) =>
          String(p.proveedor_id) === String(proveedorId) &&
          (!dependenciaId || String(p.dependencia_id) === String(dependenciaId))
      )
    : [];

  const proveedor = useMemo(
    () => proveedores.find((p) => String(p.id) === String(proveedorId)),
    [proveedores, proveedorId]
  );

  function precioDe(productoId) {
    return pactado.get(`${productoId}-${proveedorId}`) ?? 0;
  }

  async function accion(ruta, mensajeOk) {
    setError("");
    setOk("");
    try {
      await api.post(ruta);
      setOk(mensajeOk);
      await cargar();
    } catch (e) {
      setError(e.message);
    }
  }

  async function crear(evento) {
    evento.preventDefault();
    setError("");
    setOk("");
    try {
      const pedido = await api.post("/api/pedidos", {
        proveedor_id: Number(proveedorId),
        lineas: lineas
          .filter((l) => l.producto_id && l.cantidad)
          .map((l) => ({ producto_id: Number(l.producto_id), cantidad: Number(l.cantidad) })),
      });
      setOk(
        pedido.estado === "ACUMULANDO"
          ? `Orden ${pedido.numero_orden} creada en ACUMULANDO: aún no alcanza el mínimo del proveedor.`
          : `Orden ${pedido.numero_orden} creada y lista para emitir.`
      );
      setLineas([{ ...LINEA_VACIA }]);
      await cargar();
    } catch (e) {
      setError(e.message);
    }
  }

  // Lleva a la orden las cantidades de la bolsa del proveedor. Sin filtro de dependencia,
  // para que aparezcan todos los materiales que la bolsa propone.
  function cargarDesdeBolsa(bolsa) {
    setProveedorId(String(bolsa.proveedor_id));
    setDependenciaId("");
    setLineas(
      bolsa.items.length > 0
        ? bolsa.items.map((i) => ({ producto_id: String(i.producto_id), cantidad: String(i.cantidad_sugerida) }))
        : [{ ...LINEA_VACIA }]
    );
    setOk(`Pedido Mayor de ${bolsa.proveedor} cargado con ${bolsa.items.length} materiales. Revisa y crea la orden.`);
  }

  const total = lineas.reduce(
    (suma, l) => suma + (Number(l.cantidad) || 0) * precioDe(l.producto_id),
    0
  );

  return (
    <div className="space-y-4">
      <TituloModulo>1. Pedidos y Contrato</TituloModulo>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="min-w-0 space-y-4">
        <Tarjeta titulo="Nueva orden de pedido">
          <form onSubmit={crear} className="space-y-3">
            <div className="grid gap-3 md:grid-cols-3">
              <Campo etiqueta="Proveedor">
                <select
                  className={claseInput}
                  required
                  value={proveedorId}
                  onChange={(e) => {
                    setProveedorId(e.target.value);
                    setLineas([{ ...LINEA_VACIA }]);
                  }}
                >
                  <option value="">Seleccionar…</option>
                  {proveedores.map((p) => (
                    <option key={p.id} value={p.id}>{p.nombre}</option>
                  ))}
                </select>
              </Campo>
              <Campo etiqueta="Dependencia">
                <select
                  className={claseInput}
                  value={dependenciaId}
                  disabled={!proveedorId}
                  onChange={(e) => {
                    setDependenciaId(e.target.value);
                    setLineas([{ ...LINEA_VACIA }]);
                  }}
                >
                  <option value="">Todas</option>
                  {dependencias.map((d) => (
                    <option key={d.id} value={d.id}>{d.nombre}</option>
                  ))}
                </select>
              </Campo>
              {proveedor && (
                <div className="flex items-end text-xs text-gray-600">
                  <p>
                    Mínimo de pedido: <strong>{formatearMoneda(proveedor.monto_minimo_pedido)}</strong>
                    {proveedor.contrato_ref && <> · Contrato {proveedor.contrato_ref}</>}
                  </p>
                </div>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <th className={claseTh}>Material</th>
                    <th className={`${claseTh} text-right`}>Negativos</th>
                    <th className={`${claseTh} text-right`}>Cantidad</th>
                    <th className={`${claseTh} text-right`}>Costo pactado</th>
                    <th className={`${claseTh} text-right`}>Subtotal</th>
                    <th className={claseTh}></th>
                  </tr>
                </thead>
                <tbody>
                  {lineas.map((linea, i) => {
                    const producto = productos.find((p) => String(p.id) === String(linea.producto_id));
                    const precio = precioDe(linea.producto_id);
                    return (
                      <tr key={i} className="odd:bg-white even:bg-zebra">
                        <td className={claseTd}>
                          <select
                            className={`${claseInput} w-full`}
                            value={linea.producto_id}
                            disabled={!proveedorId}
                            onChange={(e) =>
                              setLineas(lineas.map((l, j) => (j === i ? { ...l, producto_id: e.target.value } : l)))
                            }
                          >
                            <option value="">{proveedorId ? "Seleccionar…" : "Elige el proveedor"}</option>
                            {disponibles.map((p) => (
                              <option key={p.id} value={p.id}>{p.nombre}</option>
                            ))}
                          </select>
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
                            onChange={(e) =>
                              setLineas(lineas.map((l, j) => (j === i ? { ...l, cantidad: e.target.value } : l)))
                            }
                          />
                        </td>
                        <td className={`${claseTd} ${claseNum}`}>{producto ? formatearMoneda(precio) : "—"}</td>
                        <td className={`${claseTd} ${claseNum}`}>
                          {formatearMoneda((Number(linea.cantidad) || 0) * precio)}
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
              <button
                type="button"
                className={claseBoton}
                onClick={() => setLineas([...lineas, { ...LINEA_VACIA }])}
              >
                <Plus size={16} /> Agregar línea
              </button>
              <span className="ml-auto text-sm">
                Estimado: <strong className="tabular-nums">{formatearMoneda(total)}</strong>
              </span>
              <button type="submit" className={clasePrimario} disabled={!proveedorId}>Crear orden</button>
            </div>
          </form>

          <div className="mt-3">
            <Mensaje>{error}</Mensaje>
            <Mensaje tipo="ok">{ok}</Mensaje>
          </div>
        </Tarjeta>

        <Tarjeta titulo="Órdenes de pedido">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className={claseTh}>Orden</th>
                  <th className={claseTh}>Proveedor</th>
                  <th className={claseTh}>Materiales</th>
                  <th className={`${claseTh} text-right`}>Total</th>
                  <th className={`${claseTh} text-right`}>Mínimo</th>
                  <th className={claseTh}>Estado</th>
                  <th className={claseTh}>Acción</th>
                </tr>
              </thead>
              <tbody>
                {pedidos.map((p) => (
                  <tr key={p.id} className="odd:bg-white even:bg-zebra align-top">
                    <td className={`${claseTd} font-medium`}>{p.numero_orden}</td>
                    <td className={claseTd}>{p.proveedor}</td>
                    <td className={`${claseTd} text-xs text-gray-600`}>
                      {p.lineas.map((l) => (
                        <div key={l.producto_id}>
                          {l.nombre} × {formatearNumero(l.cantidad)}
                        </div>
                      ))}
                    </td>
                    <td className={`${claseTd} ${claseNum}`}>{formatearMoneda(p.total)}</td>
                    <td className={`${claseTd} ${claseNum} text-gray-500`}>{formatearMoneda(p.monto_minimo)}</td>
                    <td className={claseTd}>
                      <span className={`inline-block whitespace-nowrap rounded px-2 py-0.5 text-xs ${ESTILO_ESTADO[p.estado] ?? ""}`}>
                        {TEXTO_ESTADO[p.estado] ?? p.estado}
                      </span>
                    </td>
                    <td className={claseTd}>
                      {p.estado === "ACUMULANDO" && (
                        <button
                          type="button"
                          className={claseBoton}
                          onClick={() => accion(`/api/pedidos/${p.id}/emitir`, `Orden ${p.numero_orden} emitida`)}
                        >
                          <Send size={14} /> Emitir
                        </button>
                      )}
                      {p.estado === "PENDIENTE" && (
                        <button
                          type="button"
                          className={claseBoton}
                          onClick={() =>
                            accion(`/api/pedidos/${p.id}/verificar-contrato`, `Orden ${p.numero_orden} verificada`)
                          }
                        >
                          <CheckCircle2 size={14} /> Verificar contrato
                        </button>
                      )}
                      {p.estado === "VERIFICADO_CONTRATO" && (
                        <span className="text-xs text-gray-500">Listo para facturar</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pedidos.length === 0 && <Vacio>Todavía no hay órdenes de pedido.</Vacio>}
        </Tarjeta>
      </div>

      <aside>
        <Tarjeta titulo="Bolsa de negativos por proveedor">
          <p className="mb-4 text-xs text-gray-500">
            Materiales que ya salieron sin factura, agrupados por proveedor. El Pedido Mayor se habilita
            cuando el monto acumulado alcanza el mínimo del proveedor.
          </p>
          <div className="space-y-3">
            {acumulacion.map((b) => {
              const porcentaje =
                Number(b.monto_minimo) > 0
                  ? Math.min(100, (Number(b.monto_acumulado) / Number(b.monto_minimo)) * 100)
                  : 100;
              return (
                <div key={b.proveedor_id} className="rounded border border-gray-200 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold">{b.proveedor}</p>
                    {b.alcanza_minimo && <CheckCircle2 size={16} className="shrink-0 text-ok-texto" />}
                  </div>
                  <p className="mt-1 text-lg font-semibold tabular-nums">{formatearMoneda(b.monto_acumulado)}</p>
                  <p className="text-xs text-gray-500">
                    Mínimo {formatearMoneda(b.monto_minimo)}
                    {!b.alcanza_minimo && <> · faltan {formatearMoneda(b.faltante)}</>}
                  </p>
                  <div className="mt-2 h-2 rounded bg-gray-100">
                    <div
                      className={`h-2 rounded ${b.alcanza_minimo ? "bg-ok-texto" : "bg-azul"}`}
                      style={{ width: `${porcentaje}%` }}
                    />
                  </div>
                  <p className="mt-2 text-xs text-gray-500">{b.items.length} materiales por reponer</p>
                  {b.items.length > 0 && (
                    <button
                      type="button"
                      className={`${b.alcanza_minimo ? clasePrimario : claseBoton} mt-2 w-full justify-center`}
                      disabled={!b.alcanza_minimo}
                      onClick={() => cargarDesdeBolsa(b)}
                    >
                      Generar Pedido Mayor
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          {acumulacion.length === 0 && <Vacio>No hay proveedores registrados.</Vacio>}
        </Tarjeta>
      </aside>
      </div>
    </div>
  );
}
