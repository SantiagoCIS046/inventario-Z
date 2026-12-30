import { useEffect, useState } from "react";
import { Eye, X } from "lucide-react";
import { formatearDinero, formatearNumero, useAlmacen } from "../almacen.js";
import { Tarjeta, claseBoton, claseNum, claseTd, claseTh } from "../components/ui.jsx";

// AAAA-MM-DD -> DD/MM/AAAA
function fechaLegible(iso) {
  const [anio, mes, dia] = String(iso).split("-");
  return anio && mes && dia ? `${dia}/${mes}/${anio}` : iso;
}

export default function Historial() {
  const { facturas } = useAlmacen();
  const [detalle, setDetalle] = useState(null);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <header>
        <h1 className="text-2xl font-semibold text-gray-900">Historial de facturas</h1>
        <p className="text-sm text-gray-500">Facturas registradas, de la más reciente a la más antigua.</p>
      </header>

      <Tarjeta>
        {facturas.length === 0 ? (
          <p className="py-10 text-center text-sm text-gray-500">Todavía no hay facturas registradas.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className={claseTh}>Número</th>
                  <th className={claseTh}>Fecha</th>
                  <th className={claseTh}>Proveedor</th>
                  <th className={`${claseTh} text-right`}>Ítems</th>
                  <th className={`${claseTh} text-right`}>Total</th>
                  <th className={claseTh}>
                    <span className="sr-only">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {facturas.map((f) => (
                  <tr key={f.id} className="odd:bg-white even:bg-zebra">
                    <td className={`${claseTd} font-medium`}>{f.numero}</td>
                    <td className={claseTd}>{fechaLegible(f.fecha)}</td>
                    <td className={claseTd}>{f.proveedor}</td>
                    <td className={`${claseTd} ${claseNum}`}>{formatearNumero(f.items.length)}</td>
                    <td className={`${claseTd} ${claseNum} font-semibold`}>{formatearDinero(f.total)}</td>
                    <td className={`${claseTd} text-right`}>
                      <button type="button" onClick={() => setDetalle(f)} className={claseBoton}>
                        <Eye size={14} /> Ver detalle
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Tarjeta>

      {detalle && <DetalleFactura factura={detalle} onCerrar={() => setDetalle(null)} />}
    </div>
  );
}

function DetalleFactura({ factura, onCerrar }) {
  useEffect(() => {
    const alTeclear = (e) => {
      if (e.key === "Escape") onCerrar();
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [onCerrar]);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-gray-900/40 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCerrar();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="titulo-detalle-factura"
        className="max-h-[90vh] w-full max-w-4xl overflow-auto rounded-lg bg-white shadow-xl"
      >
        <header className="flex items-start justify-between gap-4 border-b border-gray-200 px-5 py-4">
          <div>
            <h2 id="titulo-detalle-factura" className="text-lg font-semibold text-gray-900">
              Factura {factura.numero}
            </h2>
            <p className="text-sm text-gray-500">
              {factura.proveedor} · {fechaLegible(factura.fecha)}
            </p>
          </div>
          <button
            type="button"
            onClick={onCerrar}
            aria-label="Cerrar"
            className="rounded p-1 text-gray-500 hover:bg-gray-100 hover:text-gray-900"
          >
            <X size={18} />
          </button>
        </header>

        <div className="space-y-4 p-5">
          {factura.observaciones && (
            <p className="text-sm text-gray-600">Observaciones: {factura.observaciones}</p>
          )}

          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className={claseTh}>Código</th>
                <th className={claseTh}>Producto</th>
                <th className={claseTh}>Unidad</th>
                <th className={`${claseTh} text-right`}>Cantidad</th>
                <th className={`${claseTh} text-right`}>Costo unitario</th>
                <th className={`${claseTh} text-right`}>Subtotal</th>
              </tr>
            </thead>
            <tbody>
              {factura.items.map((item, i) => (
                <tr key={`${item.codigo}-${i}`} className="odd:bg-white even:bg-zebra">
                  <td className={`${claseTd} font-medium`}>{item.codigo}</td>
                  <td className={claseTd}>{item.nombre}</td>
                  <td className={claseTd}>{item.unidad}</td>
                  <td className={`${claseTd} ${claseNum}`}>{formatearNumero(item.cantidad)}</td>
                  <td className={`${claseTd} ${claseNum}`}>{formatearDinero(item.costoUnitario)}</td>
                  <td className={`${claseTd} ${claseNum}`}>{formatearDinero(item.subtotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <dl className="ml-auto grid w-80 grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm">
            <dt className="text-gray-600">Subtotal</dt>
            <dd className="text-right tabular-nums">{formatearDinero(factura.subtotal)}</dd>
            <dt className="text-gray-600">IVA</dt>
            <dd className="text-right tabular-nums">{factura.aplicaIva ? formatearDinero(factura.iva) : "No aplica"}</dd>
            <dt className="border-t border-gray-200 pt-1 font-semibold text-gray-900">Total</dt>
            <dd className="border-t border-gray-200 pt-1 text-right font-semibold tabular-nums text-gray-900">
              {formatearDinero(factura.total)}
            </dd>
          </dl>
        </div>
      </div>
    </div>
  );
}
