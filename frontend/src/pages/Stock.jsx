import { useEffect, useState } from "react";
import { api, formatearMoneda, formatearNumero } from "../api.js";

export default function Stock() {
  const [stock, setStock] = useState([]);
  const [valorizacion, setValorizacion] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([api.get("/api/stock"), api.get("/api/valorizacion")])
      .then(([s, v]) => {
        setStock(s);
        setValorizacion(v);
      })
      .catch((e) => setError(e.message));
  }, []);

  const valorPorProducto = (id) => valorizacion?.productos.find((p) => p.producto_id === id);

  return (
    <div className="card">
      <h2>Stock actual</h2>
      {error && <p className="mensaje-error">{error}</p>}
      {stock.length === 0 ? (
        <p className="vacio">No hay productos registrados.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Producto</th>
              <th>Categoría</th>
              <th className="numero">Stock</th>
              <th className="numero">Mínimo</th>
              <th className="numero">Costo último pedido</th>
              <th className="numero">Valor</th>
            </tr>
          </thead>
          <tbody>
            {stock.map((p) => {
              const v = valorPorProducto(p.producto_id);
              return (
                <tr key={p.producto_id} className={p.bajo_minimo ? "alerta" : ""}>
                  <td>{p.nombre}</td>
                  <td>{p.categoria}</td>
                  <td className="numero">{formatearNumero(p.stock_teorico)} {p.unidad}</td>
                  <td className="numero">{formatearNumero(p.stock_minimo)}</td>
                  <td className="numero">{v?.costo_ultimo_pedido != null ? formatearMoneda(v.costo_ultimo_pedido) : "—"}</td>
                  <td className="numero">{v?.valor != null ? formatearMoneda(v.valor) : "—"}</td>
                </tr>
              );
            })}
          </tbody>
          {valorizacion && (
            <tfoot>
              <tr>
                <th colSpan={5} className="numero">Total del inventario</th>
                <th className="numero">{formatearMoneda(valorizacion.total)}</th>
              </tr>
            </tfoot>
          )}
        </table>
      )}
    </div>
  );
}
