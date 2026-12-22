import { useEffect, useMemo, useState } from "react";
import { FileText, PackagePlus, Wallet } from "lucide-react";
import { api, formatearMoneda, formatearNumero } from "../api.js";
import EscanearFactura from "../components/EscanearFactura.jsx";
import { Mensaje } from "../components/ui.jsx";

function Indicador({ icono: Icono, etiqueta, valor }) {
  return (
    <div className="flex items-center gap-4 rounded-xl bg-white px-5 py-4 shadow-sm ring-1 ring-gray-200">
      <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-cabecera text-azul">
        <Icono size={20} />
      </span>
      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-gray-500">{etiqueta}</p>
        <p className="text-xl font-semibold tabular-nums text-gray-900">{valor}</p>
      </div>
    </div>
  );
}

export default function Entradas() {
  const [proveedores, setProveedores] = useState([]);
  const [productos, setProductos] = useState([]);
  const [dependencias, setDependencias] = useState([]);
  const [facturas, setFacturas] = useState([]);
  const [error, setError] = useState("");

  async function cargar() {
    try {
      const [prov, prod, deps, fact] = await Promise.all([
        api.get("/api/proveedores"),
        api.get("/api/productos"),
        api.get("/api/dependencias"),
        api.get("/api/facturas"),
      ]);
      setProveedores(prov);
      setProductos(prod);
      setDependencias(deps);
      setFacturas(fact);
    } catch (e) {
      setError(e.message);
    }
  }

  useEffect(() => {
    cargar();
  }, []);

  const indicadores = useMemo(() => {
    const valor = facturas.reduce((s, f) => s + (Number(f.cantidad) || 0) * (Number(f.costo_unitario) || 0), 0);
    const facturasUnicas = new Set(facturas.map((f) => `${f.proveedor_id}|${f.numero_factura}`)).size;
    return { valor, facturasUnicas, lineas: facturas.length };
  }, [facturas]);

  return (
    <div className="w-full space-y-6 px-6 py-6">
      <header>
        <h1 className="text-2xl font-semibold text-gray-900">Entradas</h1>
        <p className="text-sm text-gray-500">Escanee facturas de proveedores y envíe sus productos al inventario de cada dependencia.</p>
      </header>

      {error && <Mensaje>{error}</Mensaje>}

      <div className="grid gap-4 md:grid-cols-3">
        <Indicador icono={FileText} etiqueta="Facturas registradas" valor={formatearNumero(indicadores.facturasUnicas)} />
        <Indicador icono={PackagePlus} etiqueta="Líneas ingresadas" valor={formatearNumero(indicadores.lineas)} />
        <Indicador icono={Wallet} etiqueta="Valor total ingresado" valor={formatearMoneda(indicadores.valor)} />
      </div>

      <EscanearFactura proveedores={proveedores} productos={productos} dependencias={dependencias} onGuardado={cargar} />

      <section className="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-gray-200">
        <div className="flex items-center justify-between border-b border-gray-200 px-5 py-3">
          <h2 className="text-sm font-semibold text-gray-800">Entradas registradas</h2>
          <span className="text-xs text-gray-500">{facturas.length} línea(s)</span>
        </div>
        {facturas.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-gray-500">Todavía no hay entradas registradas.</p>
        ) : (
          <div className="max-h-[70vh] overflow-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-10 bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-4 py-2.5 text-left font-semibold">Nombre proveedor</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Número factura</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Fecha factura</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Producto</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Cantidad</th>
                  <th className="px-4 py-2.5 text-right font-semibold">V. unitario</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Valor total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {facturas.map((f) => (
                  <tr key={f.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 text-gray-900">{f.proveedor}</td>
                    <td className="px-4 py-2.5 font-medium text-gray-900">{f.numero_factura}</td>
                    <td className="px-4 py-2.5 text-gray-600">{f.fecha}</td>
                    <td className="px-4 py-2.5 text-gray-800">{f.producto}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{formatearNumero(f.cantidad)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{formatearMoneda(f.costo_unitario)}</td>
                    <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-gray-900">
                      {formatearMoneda((Number(f.cantidad) || 0) * (Number(f.costo_unitario) || 0))}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-cabecera/60 font-semibold text-gray-900">
                  <td className="px-4 py-2.5" colSpan={6}>Total</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{formatearMoneda(indicadores.valor)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
