import { useEffect, useMemo, useState } from "react";
import { api, formatearFecha, formatearMoneda, formatearNumero } from "../api.js";

const LINEA_VACIA = { producto_id: "", cantidad: "" };

export default function Pedidos() {
  const [proveedores, setProveedores] = useState([]);
  const [productos, setProductos] = useState([]);
  const [precios, setPrecios] = useState([]);
  const [pedidos, setPedidos] = useState([]);
  const [proveedorId, setProveedorId] = useState("");
  const [lineas, setLineas] = useState([LINEA_VACIA]);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");

  async function cargar() {
    const [pr, p, pc, ped] = await Promise.all([
      api.get("/api/proveedores"),
      api.get("/api/productos"),
      api.get("/api/precios"),
      api.get("/api/pedidos"),
    ]);
    setProveedores(pr);
    setProductos(p);
    setPrecios(pc);
    setPedidos(ped);
  }

  useEffect(() => {
    cargar().catch((e) => setError(e.message));
  }, []);

  // Solo se ofrecen los productos que tienen precio con el proveedor elegido.
  const productosDelProveedor = useMemo(() => {
    if (!proveedorId) return [];
    const ids = new Set(
      precios.filter((x) => x.proveedor_id === Number(proveedorId)).map((x) => x.producto_id)
    );
    return productos.filter((p) => ids.has(p.id));
  }, [precios, productos, proveedorId]);

  function precioDe(productoId) {
    const precio = precios.find(
      (x) => x.proveedor_id === Number(proveedorId) && x.producto_id === Number(productoId)
    );
    return precio ? Number(precio.costo_unitario) : null;
  }

  const total = lineas.reduce((suma, l) => {
    const costo = l.producto_id ? precioDe(l.producto_id) : null;
    return costo !== null && l.cantidad ? suma + costo * Number(l.cantidad) : suma;
  }, 0);

  function cambiarProveedor(valor) {
    setProveedorId(valor);
    setLineas([LINEA_VACIA]);
  }

  function cambiarLinea(indice, campo, valor) {
    setLineas((previas) =>
      previas.map((l, i) => (i === indice ? { ...l, [campo]: valor } : l))
    );
  }

  function quitarLinea(indice) {
    setLineas((previas) => (previas.length === 1 ? previas : previas.filter((_, i) => i !== indice)));
  }

  async function crearPedido(evento) {
    evento.preventDefault();
    setError("");
    setOk("");

    const validas = lineas.filter((l) => l.producto_id && l.cantidad);
    if (!proveedorId || validas.length === 0) {
      setError("Elige un proveedor y al menos un producto con cantidad");
      return;
    }

    setEnviando(true);
    try {
      await api.post("/api/pedidos", {
        proveedor_id: Number(proveedorId),
        lineas: validas.map((l) => ({ producto_id: Number(l.producto_id), cantidad: Number(l.cantidad) })),
      });
      setOk("Pedido creado");
      setLineas([LINEA_VACIA]);
      await cargar();
    } catch (e) {
      setError(e.message);
    } finally {
      setEnviando(false);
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
    <>
      <div className="card">
        <h2>Nuevo pedido a proveedor</h2>
        <form onSubmit={crearPedido}>
          <div className="grid-form" style={{ marginBottom: 16 }}>
            <label>
              Proveedor
              <select value={proveedorId} onChange={(e) => cambiarProveedor(e.target.value)} required>
                <option value="">Seleccionar…</option>
                {proveedores.map((p) => (
                  <option key={p.id} value={p.id}>{p.nombre}</option>
                ))}
              </select>
            </label>
          </div>

          {proveedorId && productosDelProveedor.length === 0 && (
            <p className="vacio">
              Este proveedor no tiene precios registrados. Agrégalos en la sección Catálogos.
            </p>
          )}

          {proveedorId && productosDelProveedor.length > 0 && (
            <table>
              <thead>
                <tr>
                  <th>Producto</th>
                  <th className="numero">Costo unitario</th>
                  <th className="numero">Cantidad</th>
                  <th className="numero">Subtotal</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {lineas.map((linea, indice) => {
                  const costo = linea.producto_id ? precioDe(linea.producto_id) : null;
                  const subtotal = costo !== null && linea.cantidad ? costo * Number(linea.cantidad) : null;
                  return (
                    <tr key={indice}>
                      <td>
                        <select
                          value={linea.producto_id}
                          onChange={(e) => cambiarLinea(indice, "producto_id", e.target.value)}
                        >
                          <option value="">Seleccionar…</option>
                          {productosDelProveedor.map((p) => (
                            <option key={p.id} value={p.id}>{p.nombre} ({p.unidad})</option>
                          ))}
                        </select>
                      </td>
                      <td className="numero">{costo !== null ? formatearMoneda(costo) : "—"}</td>
                      <td className="numero">
                        <input
                          className="cantidad"
                          type="number"
                          step="0.001"
                          min="0.001"
                          value={linea.cantidad}
                          onChange={(e) => cambiarLinea(indice, "cantidad", e.target.value)}
                        />
                      </td>
                      <td className="numero">{subtotal !== null ? formatearMoneda(subtotal) : "—"}</td>
                      <td>
                        <button type="button" onClick={() => quitarLinea(indice)}>Quitar</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {proveedorId && productosDelProveedor.length > 0 && (
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 12 }}>
              <button type="button" onClick={() => setLineas((previas) => [...previas, LINEA_VACIA])}>
                + Agregar producto
              </button>
              <strong>Total: {formatearMoneda(total)}</strong>
              <button className="primario" type="submit" disabled={enviando}>
                {enviando ? "Creando…" : "Crear pedido"}
              </button>
            </div>
          )}
        </form>
        {error && <p className="mensaje-error">{error}</p>}
        {ok && <p className="mensaje-ok">{ok}</p>}
      </div>

      <div className="card">
        <h2>Pedidos</h2>
        {pedidos.length === 0 ? (
          <p className="vacio">Aún no hay pedidos.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Proveedor</th>
                <th>Productos</th>
                <th>Estado</th>
                <th className="numero">Total</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {pedidos.map((p) => (
                <tr key={p.id}>
                  <td>{formatearFecha(p.fecha)}</td>
                  <td>{p.proveedor}</td>
                  <td>
                    {p.lineas.map((l) => (
                      <div key={l.producto_id}>
                        {formatearNumero(l.cantidad)} × {l.nombre}
                      </div>
                    ))}
                  </td>
                  <td>{p.estado}</td>
                  <td className="numero">{formatearMoneda(p.total)}</td>
                  <td>
                    {p.estado === "pendiente" && (
                      <button className="primario" onClick={() => marcarRecibido(p)}>
                        Marcar recibido
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
