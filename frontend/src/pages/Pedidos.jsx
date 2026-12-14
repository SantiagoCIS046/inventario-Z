import { useEffect, useMemo, useState } from "react";
import { PackageCheck, Send } from "lucide-react";
import { api, formatearFecha, formatearMoneda, formatearNumero } from "../api.js";
import {
  Mensaje,
  Tarjeta,
  Vacio,
  claseBoton,
  claseInput,
  claseNum,
  claseTd,
  claseTh,
  clasePrimario,
} from "../components/ui.jsx";

const LINEA_VACIA = { producto_id: "", cantidad: "" };

export default function Pedidos() {
  const [proveedores, setProveedores] = useState([]);
  const [productos, setProductos] = useState([]);
  const [precios, setPrecios] = useState([]);
  const [pedidos, setPedidos] = useState([]);
  const [reposicion, setReposicion] = useState([]);
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");

  async function cargar() {
    try {
      const [pr, p, pc, ped, rep] = await Promise.all([
        api.get("/api/proveedores"),
        api.get("/api/productos"),
        api.get("/api/precios"),
        api.get("/api/pedidos"),
        api.get("/api/reposicion"),
      ]);
      setProveedores(pr);
      setProductos(p);
      setPrecios(pc);
      setPedidos(ped);
      setReposicion(rep);
    } catch (e) {
      setError(e.message);
    }
  }

  useEffect(() => {
    cargar();
  }, []);

  // Productos agrupados por proveedor de referencia, para generar un pedido por proveedor.
  const grupos = useMemo(() => {
    const mapa = new Map();
    for (const fila of reposicion) {
      const clave = fila.proveedor_id ?? 0;
      if (!mapa.has(clave)) {
        mapa.set(clave, { proveedor_id: fila.proveedor_id, nombre: fila.proveedor ?? "Sin proveedor de referencia", filas: [] });
      }
      mapa.get(clave).filas.push(fila);
    }
    return [...mapa.values()];
  }, [reposicion]);

  async function pedirReposicion(grupo) {
    const lineas = grupo.filas
      .filter((f) => f.cantidad_sugerida > 0)
      .map((f) => ({ producto_id: f.producto_id, cantidad: Number(f.cantidad_sugerida) }));
    if (lineas.length === 0) return;
    setError("");
    setOk("");
    try {
      await api.post("/api/pedidos", { proveedor_id: grupo.proveedor_id, lineas });
      setOk(`Pedido a ${grupo.nombre} creado con ${lineas.length} producto(s)`);
      await cargar();
    } catch (e) {
      setError(e.message);
    }
  }

  async function marcarRecibido(pedido) {
    setError("");
    setOk("");
    try {
      await api.post(`/api/pedidos/${pedido.id}/recibir`);
      setOk(`Pedido #${pedido.id} recibido: las cantidades entraron a bodega`);
      await cargar();
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <div className="space-y-4">
      <Mensaje>{error}</Mensaje>
      <Mensaje tipo="ok">{ok}</Mensaje>

      <Tarjeta titulo="Reposición sugerida">
        {grupos.length === 0 ? (
          <Vacio>Ningún producto está en o bajo su stock mínimo.</Vacio>
        ) : (
          <div className="space-y-5">
            {grupos.map((grupo) => {
              const costoTotal = grupo.filas.reduce((suma, f) => suma + Number(f.costo_estimado ?? 0), 0);
              return (
                <div key={grupo.proveedor_id ?? "sin"}>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold">
                      {grupo.nombre}{" "}
                      <span className="font-normal text-gray-500">· costo estimado {formatearMoneda(costoTotal)}</span>
                    </h3>
                    <button
                      type="button"
                      className={claseBoton}
                      disabled={!grupo.proveedor_id}
                      onClick={() => pedirReposicion(grupo)}
                    >
                      <Send size={14} /> Generar pedido
                    </button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse">
                      <thead>
                        <tr>
                          <th className={claseTh}>Producto</th>
                          <th className={`${claseTh} text-right`}>Stock</th>
                          <th className={`${claseTh} text-right`}>Mínimo</th>
                          <th className={`${claseTh} text-right`}>Sugerido</th>
                          <th className={`${claseTh} text-right`}>Costo unit.</th>
                          <th className={`${claseTh} text-right`}>Costo estimado</th>
                        </tr>
                      </thead>
                      <tbody>
                        {grupo.filas.map((f) => (
                          <tr key={f.producto_id} className="odd:bg-white even:bg-zebra">
                            <td className={claseTd}>{f.nombre}</td>
                            <td className={`${claseTd} ${claseNum}`}>{formatearNumero(f.stock_teorico)}</td>
                            <td className={`${claseTd} ${claseNum}`}>{formatearNumero(f.stock_minimo)}</td>
                            <td className={`${claseTd} ${claseNum} font-semibold`}>{formatearNumero(f.cantidad_sugerida)}</td>
                            <td className={`${claseTd} ${claseNum}`}>{formatearMoneda(f.costo_unitario)}</td>
                            <td className={`${claseTd} ${claseNum}`}>{formatearMoneda(f.costo_estimado)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Tarjeta>

      <NuevoPedido proveedores={proveedores} productos={productos} precios={precios} alCrear={() => { setOk("Pedido creado"); cargar(); }} alError={setError} />

      <Tarjeta titulo="Pedidos">
        {pedidos.length === 0 ? (
          <Vacio>Aún no hay pedidos.</Vacio>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className={claseTh}>Fecha</th>
                  <th className={claseTh}>Proveedor</th>
                  <th className={claseTh}>Productos</th>
                  <th className={claseTh}>Estado</th>
                  <th className={`${claseTh} text-right`}>Total</th>
                  <th className={claseTh} />
                </tr>
              </thead>
              <tbody>
                {pedidos.map((p) => (
                  <tr key={p.id} className="odd:bg-white even:bg-zebra">
                    <td className={claseTd}>{formatearFecha(p.fecha)}</td>
                    <td className={claseTd}>{p.proveedor}</td>
                    <td className={claseTd}>
                      {p.lineas.map((l) => (
                        <div key={l.producto_id}>
                          {formatearNumero(l.cantidad)} × {l.nombre}
                        </div>
                      ))}
                    </td>
                    <td className={claseTd}>{p.estado}</td>
                    <td className={`${claseTd} ${claseNum}`}>{formatearMoneda(p.total)}</td>
                    <td className={claseTd}>
                      {p.estado === "pendiente" && (
                        <button type="button" className={clasePrimario} onClick={() => marcarRecibido(p)}>
                          <PackageCheck size={14} /> Marcar recibido
                        </button>
                      )}
                    </td>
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

// Pedido manual: solo ofrece los productos que tienen precio con el proveedor elegido.
function NuevoPedido({ proveedores, productos, precios, alCrear, alError }) {
  const [proveedorId, setProveedorId] = useState("");
  const [lineas, setLineas] = useState([LINEA_VACIA]);
  const [enviando, setEnviando] = useState(false);

  const productosDelProveedor = useMemo(() => {
    if (!proveedorId) return [];
    const ids = new Set(precios.filter((x) => x.proveedor_id === Number(proveedorId)).map((x) => x.producto_id));
    return productos.filter((p) => ids.has(p.id));
  }, [precios, productos, proveedorId]);

  function precioDe(productoId) {
    const precio = precios.find((x) => x.proveedor_id === Number(proveedorId) && x.producto_id === Number(productoId));
    return precio ? Number(precio.costo_unitario) : null;
  }

  const total = lineas.reduce((suma, l) => {
    const costo = l.producto_id ? precioDe(l.producto_id) : null;
    return costo !== null && l.cantidad ? suma + costo * Number(l.cantidad) : suma;
  }, 0);

  function cambiarLinea(indice, campo, valor) {
    setLineas((previas) => previas.map((l, i) => (i === indice ? { ...l, [campo]: valor } : l)));
  }

  async function crear(evento) {
    evento.preventDefault();
    const validas = lineas.filter((l) => l.producto_id && l.cantidad);
    if (!proveedorId || validas.length === 0) {
      alError("Elige un proveedor y al menos un producto con cantidad");
      return;
    }
    alError("");
    setEnviando(true);
    try {
      await api.post("/api/pedidos", {
        proveedor_id: Number(proveedorId),
        lineas: validas.map((l) => ({ producto_id: Number(l.producto_id), cantidad: Number(l.cantidad) })),
      });
      setLineas([LINEA_VACIA]);
      alCrear();
    } catch (e) {
      alError(e.message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Tarjeta titulo="Nuevo pedido a proveedor">
      <form onSubmit={crear} className="space-y-3">
        <label className="flex max-w-sm flex-col gap-1 text-xs font-medium text-gray-600">
          Proveedor
          <select className={claseInput} value={proveedorId} onChange={(e) => { setProveedorId(e.target.value); setLineas([LINEA_VACIA]); }} required>
            <option value="">Seleccionar…</option>
            {proveedores.map((p) => (
              <option key={p.id} value={p.id}>{p.nombre}</option>
            ))}
          </select>
        </label>

        {proveedorId && productosDelProveedor.length === 0 && (
          <Vacio>Este proveedor no tiene precios registrados. Agrégalos en Catálogos.</Vacio>
        )}

        {proveedorId && productosDelProveedor.length > 0 && (
          <>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <th className={claseTh}>Producto</th>
                    <th className={`${claseTh} text-right`}>Costo unit.</th>
                    <th className={`${claseTh} text-right`}>Cantidad</th>
                    <th className={`${claseTh} text-right`}>Subtotal</th>
                    <th className={claseTh} />
                  </tr>
                </thead>
                <tbody>
                  {lineas.map((linea, indice) => {
                    const costo = linea.producto_id ? precioDe(linea.producto_id) : null;
                    const subtotal = costo !== null && linea.cantidad ? costo * Number(linea.cantidad) : null;
                    return (
                      <tr key={indice} className="odd:bg-white even:bg-zebra">
                        <td className={claseTd}>
                          <select className={claseInput} value={linea.producto_id} onChange={(e) => cambiarLinea(indice, "producto_id", e.target.value)}>
                            <option value="">Seleccionar…</option>
                            {productosDelProveedor.map((p) => (
                              <option key={p.id} value={p.id}>{p.nombre} ({p.unidad})</option>
                            ))}
                          </select>
                        </td>
                        <td className={`${claseTd} ${claseNum}`}>{costo !== null ? formatearMoneda(costo) : "—"}</td>
                        <td className={claseTd}>
                          <input
                            type="number"
                            min="0.001"
                            step="0.001"
                            className={`${claseInput} ml-auto block w-28 text-right`}
                            value={linea.cantidad}
                            onChange={(e) => cambiarLinea(indice, "cantidad", e.target.value)}
                          />
                        </td>
                        <td className={`${claseTd} ${claseNum}`}>{subtotal !== null ? formatearMoneda(subtotal) : "—"}</td>
                        <td className={claseTd}>
                          <button
                            type="button"
                            className="text-xs text-gray-500 hover:text-red-700"
                            onClick={() => setLineas((prev) => (prev.length === 1 ? prev : prev.filter((_, i) => i !== indice)))}
                          >
                            Quitar
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button type="button" className={claseBoton} onClick={() => setLineas((prev) => [...prev, LINEA_VACIA])}>
                + Agregar producto
              </button>
              <strong className="tabular-nums">Total: {formatearMoneda(total)}</strong>
              <button type="submit" className={clasePrimario} disabled={enviando}>
                {enviando ? "Creando…" : "Crear pedido"}
              </button>
            </div>
          </>
        )}
      </form>
    </Tarjeta>
  );
}
