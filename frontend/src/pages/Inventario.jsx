import { useEffect, useMemo, useState } from "react";
import { Boxes, DollarSign, Layers, Search, TriangleAlert } from "lucide-react";
import { UMBRAL_STOCK_BAJO, formatearDinero, formatearNumero, useAlmacen } from "../almacen.js";
import { Tarjeta, claseNum, claseTd, claseTh } from "../components/ui.jsx";

const DURACION_RESALTADO_MS = 4000;

function Indicador({ icono: Icono, etiqueta, valor, alerta = false }) {
  return (
    <div className="flex items-center gap-4 rounded-xl bg-white px-5 py-4 shadow-sm ring-1 ring-gray-200">
      <span
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
          alerta ? "bg-alerta text-alerta-texto" : "bg-cabecera text-azul"
        }`}
      >
        <Icono size={20} />
      </span>
      <div className="min-w-0">
        <p className="text-xs font-medium uppercase tracking-wide text-gray-500">{etiqueta}</p>
        <p className={`whitespace-nowrap text-xl font-semibold tabular-nums ${alerta ? "text-alerta-texto" : "text-gray-900"}`}>
          {valor}
        </p>
      </div>
    </div>
  );
}

export default function Inventario({ resaltado }) {
  const { productos } = useAlmacen();
  const [busqueda, setBusqueda] = useState("");
  const [recientes, setRecientes] = useState(() => new Set());

  // Las filas tocadas por la última factura se marcan en verde y se apagan después de unos segundos.
  useEffect(() => {
    if (resaltado.codigos.length === 0) return undefined;
    setRecientes(new Set(resaltado.codigos));
    const temporizador = setTimeout(() => setRecientes(new Set()), DURACION_RESALTADO_MS);
    return () => clearTimeout(temporizador);
  }, [resaltado.id]);

  const indicadores = useMemo(
    () => ({
      skus: productos.length,
      unidades: productos.reduce((suma, p) => suma + p.stock, 0),
      valor: productos.reduce((suma, p) => suma + p.stock * p.costoUnitario, 0),
      bajos: productos.filter((p) => p.stock <= UMBRAL_STOCK_BAJO).length,
    }),
    [productos]
  );

  const termino = busqueda.trim().toLowerCase();
  const visibles = termino
    ? productos.filter((p) => p.codigo.toLowerCase().includes(termino) || p.nombre.toLowerCase().includes(termino))
    : productos;

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <header>
        <h1 className="text-2xl font-semibold text-gray-900">Inventario</h1>
        <p className="text-sm text-gray-500">
          Cada factura guardada suma sus cantidades al stock actual y actualiza el costo unitario.
        </p>
      </header>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Indicador icono={Layers} etiqueta="Productos únicos (SKU)" valor={formatearNumero(indicadores.skus)} />
        <Indicador icono={Boxes} etiqueta="Unidades en stock" valor={formatearNumero(indicadores.unidades)} />
        <Indicador icono={DollarSign} etiqueta="Valor del inventario" valor={formatearDinero(indicadores.valor)} />
        <Indicador
          icono={TriangleAlert}
          etiqueta={`Stock bajo (≤ ${UMBRAL_STOCK_BAJO})`}
          valor={formatearNumero(indicadores.bajos)}
          alerta={indicadores.bajos > 0}
        />
      </div>

      <Tarjeta
        titulo="Productos"
        acciones={
          <label className="flex items-center gap-2 rounded border border-gray-300 bg-white px-2 py-1.5 text-sm focus-within:border-azul">
            <Search size={14} className="text-gray-400" />
            <input
              type="search"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar por código o producto"
              aria-label="Buscar por código o producto"
              className="w-64 bg-transparent focus:outline-none"
            />
          </label>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className={claseTh}>Código</th>
                <th className={claseTh}>Producto</th>
                <th className={claseTh}>Unidad</th>
                <th className={`${claseTh} text-right`}>Stock anterior</th>
                <th className={`${claseTh} text-right`}>Última entrada (+)</th>
                <th className={`${claseTh} text-right`}>Stock actual</th>
                <th className={`${claseTh} text-right`}>Costo unitario</th>
                <th className={`${claseTh} text-right`}>Valor total</th>
              </tr>
            </thead>
            <tbody>
              {visibles.map((p) => {
                const reciente = recientes.has(p.codigo);
                const bajo = p.stock <= UMBRAL_STOCK_BAJO;
                return (
                  <tr
                    key={p.codigo}
                    className={`transition-colors duration-700 ${reciente ? "bg-ok" : "odd:bg-white even:bg-zebra"}`}
                  >
                    <td className={`${claseTd} whitespace-nowrap font-medium`}>{p.codigo}</td>
                    <td className={claseTd}>{p.nombre}</td>
                    <td className={claseTd}>{p.unidad}</td>
                    <td className={`${claseTd} ${claseNum} whitespace-nowrap`}>{formatearNumero(p.stockAnterior)}</td>
                    <td
                      className={`${claseTd} ${claseNum} ${
                        p.ultimaEntrada > 0 ? "font-semibold text-ok-texto" : "text-gray-400"
                      }`}
                    >
                      {p.ultimaEntrada > 0 ? `+${formatearNumero(p.ultimaEntrada)}` : "—"}
                    </td>
                    <td className={`${claseTd} ${claseNum} font-semibold ${bajo ? "text-alerta-texto" : ""}`}>
                      {formatearNumero(p.stock)}
                      {bajo && (
                        <span className="ml-2 rounded bg-alerta px-1.5 py-0.5 align-middle text-[11px] font-semibold text-alerta-texto">
                          Bajo
                        </span>
                      )}
                    </td>
                    <td className={`${claseTd} ${claseNum} whitespace-nowrap`}>{formatearDinero(p.costoUnitario)}</td>
                    <td className={`${claseTd} ${claseNum} whitespace-nowrap`}>{formatearDinero(p.stock * p.costoUnitario)}</td>
                  </tr>
                );
              })}
              {visibles.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-sm text-gray-500">
                    No hay productos que coincidan con la búsqueda.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Tarjeta>
    </div>
  );
}
