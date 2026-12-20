import { useEffect, useMemo, useState } from "react";
import { Download, FileSpreadsheet, Lock, LockKeyhole, Search } from "lucide-react";
import {
  api,
  descargarCsv,
  descargarDeApi,
  formatearMoneda,
  formatearNumero,
} from "../api.js";
import {
  BadgeEstado,
  Campo,
  Mensaje,
  Tarjeta,
  TituloModulo,
  Vacio,
  claseBoton,
  claseInput,
  claseNum,
  claseTd,
  clasePrimario,
  unicos,
} from "../components/ui.jsx";

// Encabezado de la hoja de cálculo: azul pastel de la especificación, texto negro en negrita.
const TH = "border border-gray-400 bg-cabecera px-2 py-2 text-left text-xs font-bold uppercase text-black whitespace-nowrap";
const THN = `${TH} text-right`;

const ESTADOS = ["OK", "NEGATIVO", "SALIDA", "SOBRANTE", "PENDIENTE"];
const COLOR_BARRA = {
  OK: "bg-ok-texto",
  NEGATIVO: "bg-amber-500",
  SALIDA: "bg-salida-texto",
  SOBRANTE: "bg-alerta-texto",
  PENDIENTE: "bg-gray-400",
};
const FILTROS_VACIOS = { dependencia: "", proveedor: "", estado: "", texto: "" };

export default function InventarioMensual({ periodo, alVerSalidas }) {
  const [datos, setDatos] = useState(null);
  const [dependencias, setDependencias] = useState([]);
  const [despachos, setDespachos] = useState([]);
  const [filtros, setFiltros] = useState(FILTROS_VACIOS);
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");

  async function cargar() {
    try {
      const [inventario, deps, salidas] = await Promise.all([
        api.get(`/api/inventario?mes=${periodo}`),
        api.get("/api/dependencias"),
        api.get(`/api/despachos?mes=${periodo}&limite=5000`),
      ]);
      setDatos(inventario);
      setDependencias(deps);
      setDespachos(salidas);
      setError("");
    } catch (e) {
      setError(e.message);
    }
  }

  useEffect(() => {
    cargar();
  }, [periodo]);

  const filas = datos?.filas ?? [];
  const totales = datos?.totales;
  const cerrado = datos?.cerrado ?? false;
  const proveedores = useMemo(() => unicos(filas.map((f) => f.proveedor)), [filas]);
  const dependenciasFila = useMemo(() => unicos(filas.map((f) => f.dependencia)), [filas]);
  const idPorDependencia = useMemo(() => new Map(dependencias.map((d) => [d.nombre, d.id])), [dependencias]);

  const visibles = filas.filter(
    (f) =>
      (!filtros.dependencia || f.dependencia === filtros.dependencia) &&
      (!filtros.proveedor || f.proveedor === filtros.proveedor) &&
      (!filtros.estado || f.estado === filtros.estado) &&
      (!filtros.texto || f.nombre.toLowerCase().includes(filtros.texto.toLowerCase()))
  );

  // Valor consumido por dependencia en el mes: suma del costo de sus despachos.
  const consumoPorDependencia = useMemo(() => {
    const mapa = new Map();
    for (const d of despachos) {
      mapa.set(d.dependencia, (mapa.get(d.dependencia) ?? 0) + Number(d.costo_total ?? 0));
    }
    return [...mapa.entries()].sort((a, b) => b[1] - a[1]);
  }, [despachos]);
  const valorConsumido = consumoPorDependencia.reduce((suma, [, valor]) => suma + valor, 0);

  const sinContar = filas.filter((f) => f.conteo_fisico === null).length;

  // Guarda el conteo físico al salir del campo. Si no cambió, no hace nada.
  async function guardarConteo(fila, texto) {
    if (texto === "" || Number(texto) === Number(fila.conteo_fisico)) return;
    setError("");
    setOk("");
    try {
      await api.put(`/api/conteos/mensual/${periodo}/${fila.producto_id}`, {
        cantidad_fisica: Number(texto),
      });
      setOk(`Conteo de ${fila.nombre} guardado`);
      await cargar();
    } catch (e) {
      setError(e.message);
    }
  }

  async function cerrarMes() {
    const mensaje =
      `Se guardará la fotografía oficial de ${periodo}.\n\n` +
      "Después no se podrán registrar facturas, despachos, ajustes ni correcciones de conteo " +
      "con fecha de ese mes. Esta acción no se puede deshacer.\n\n¿Ejecutar el cierre del mes?";
    if (!window.confirm(mensaje)) return;
    setError("");
    setOk("");
    try {
      await api.post(`/api/cierres/${periodo}`);
      setOk(`Mes ${periodo} cerrado`);
      await cargar();
    } catch (e) {
      setError(e.message);
    }
  }

  // El libro de Excel lo arma el servidor con todo el periodo, no solo lo que está filtrado.
  async function exportarExcel() {
    setError("");
    setOk("");
    try {
      await descargarDeApi(`/api/cierres/${periodo}/excel`, `conciliacion-${periodo}.xlsx`);
      setOk(`Excel de ${periodo} descargado`);
    } catch (e) {
      setError(e.message);
    }
  }

  function exportar() {
    descargarCsv(
      `conciliacion-${periodo}.csv`,
      ["#", "Dependencia", "Proveedor", "Material", "Unidad", "Saldo inicial", "Ingreso facturas",
       "Salidas diarias", "Ajustes", "Negativos", "Stock teórico", "Conteo físico", "Diferencia",
       "Costo unitario (COP)", "Valor en bodega (COP)", "Estado"],
      visibles.map((f, i) => [
        i + 1, f.dependencia, f.proveedor ?? "", f.nombre, f.unidad, f.saldo_inicial, f.recibido,
        f.despachado, f.ajuste, f.cantidad_negativos, f.stock_teorico, f.conteo_fisico ?? "",
        f.diferencia ?? "", f.costo_unitario ?? "", f.valor ?? "", f.estado,
      ])
    );
  }

  return (
    <div className="space-y-4">
      <TituloModulo>4. Conteo Mensual (Excel)</TituloModulo>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_270px]">
      <div className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-end gap-3 rounded-lg bg-white p-3 shadow-sm ring-1 ring-gray-200">
          <Campo etiqueta="Dependencia">
            <select className={claseInput} value={filtros.dependencia} onChange={(e) => setFiltros({ ...filtros, dependencia: e.target.value })}>
              <option value="">Todas</option>
              {dependenciasFila.map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
          </Campo>
          <Campo etiqueta="Proveedor">
            <select className={claseInput} value={filtros.proveedor} onChange={(e) => setFiltros({ ...filtros, proveedor: e.target.value })}>
              <option value="">Todos</option>
              {proveedores.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </Campo>
          <Campo etiqueta="Estado">
            <select className={claseInput} value={filtros.estado} onChange={(e) => setFiltros({ ...filtros, estado: e.target.value })}>
              <option value="">Todos</option>
              {ESTADOS.map((e) => (
                <option key={e} value={e}>{e}</option>
              ))}
            </select>
          </Campo>
          <Campo etiqueta="Buscar material">
            <span className="relative">
              <Search size={14} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                className={`${claseInput} pl-7`}
                placeholder="Nombre del producto…"
                value={filtros.texto}
                onChange={(e) => setFiltros({ ...filtros, texto: e.target.value })}
              />
            </span>
          </Campo>
          <div className="ml-auto flex flex-wrap gap-2">
            <button type="button" className={claseBoton} onClick={exportar} disabled={visibles.length === 0}>
              <Download size={16} /> CSV
            </button>
            <button type="button" className={claseBoton} onClick={exportarExcel} disabled={filas.length === 0}>
              <FileSpreadsheet size={16} /> Excel
            </button>
            {cerrado ? (
              <span className="inline-flex items-center gap-1.5 rounded bg-gray-100 px-3 py-1.5 text-sm text-gray-600">
                <Lock size={16} /> Mes cerrado
              </span>
            ) : (
              <button type="button" className={clasePrimario} onClick={cerrarMes} disabled={filas.length === 0}>
                <LockKeyhole size={16} /> Ejecutar cierre del mes
              </button>
            )}
          </div>
        </div>

        <Mensaje>{error}</Mensaje>
        <Mensaje tipo="ok">{ok}</Mensaje>

        {cerrado ? (
          <p className="rounded bg-gray-100 px-3 py-2 text-xs text-gray-600">
            Estás viendo la fotografía guardada al cerrar {periodo}. Los datos ya no cambian.
          </p>
        ) : (
          sinContar > 0 && (
            <p className="rounded bg-salida px-3 py-2 text-xs text-salida-texto">
              Faltan {sinContar} conteos. El cierre del mes exige contar todos los materiales.
            </p>
          )
        )}

        <div className="overflow-x-auto rounded-lg bg-white shadow-sm ring-1 ring-gray-200">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className={TH}>#</th>
                <th className={TH}>Dependencia</th>
                <th className={TH}>Proveedor</th>
                <th className={TH}>Material</th>
                <th className={THN}>Saldo inicial</th>
                <th className={THN}>Ingreso facturas</th>
                <th className={THN}>Salidas diarias</th>
                <th className={THN}>Ajustes</th>
                <th className={THN}>Negativos</th>
                <th className={THN}>Stock teórico</th>
                <th className={THN}>Conteo físico</th>
                <th className={THN}>Diferencia</th>
                <th className={THN}>Costo unit. (COP)</th>
                <th className={THN}>Valor en bodega (COP)</th>
                <th className={TH}>Estado</th>
              </tr>
            </thead>
            <tbody>
              {visibles.map((f, i) => (
                <tr key={f.producto_id} className="odd:bg-white even:bg-zebra hover:bg-blue-50/60">
                  <td className={`${claseTd} text-center text-gray-500`}>{i + 1}</td>
                  <td className={`${claseTd} text-xs`}>{f.dependencia}</td>
                  <td className={`${claseTd} text-xs`}>{f.proveedor ?? "Sin proveedor"}</td>
                  <td className={`${claseTd} font-medium`}>
                    {f.nombre}
                    <div className="text-xs font-normal text-gray-500">
                      {f.categoria} · {f.unidad}
                    </div>
                  </td>
                  <td className={`${claseTd} ${claseNum} text-gray-500`}>{formatearNumero(f.saldo_inicial)}</td>
                  <td className={`${claseTd} ${claseNum}`}>{formatearNumero(f.recibido)}</td>
                  <td className={`${claseTd} ${claseNum}`}>{formatearNumero(f.despachado)}</td>
                  <td className={`${claseTd} ${claseNum} text-gray-500`}>{formatearNumero(f.ajuste)}</td>
                  <td className={`${claseTd} ${claseNum}`}>
                    {Number(f.cantidad_negativos) > 0 ? (
                      <span className="inline-block rounded bg-amber-100 px-1.5 font-semibold text-amber-800">
                        {formatearNumero(f.cantidad_negativos)}
                      </span>
                    ) : (
                      <span className="text-gray-400">0</span>
                    )}
                  </td>
                  <td className={`${claseTd} ${claseNum} font-medium`}>{formatearNumero(f.stock_teorico)}</td>
                  <td className={claseTd}>
                    {cerrado ? (
                      <div className={claseNum}>{formatearNumero(f.conteo_fisico)}</div>
                    ) : (
                      <input
                        key={`${periodo}-${f.producto_id}-${f.conteo_fisico}`}
                        type="number"
                        min="0"
                        step="0.001"
                        defaultValue={f.conteo_fisico ?? ""}
                        onBlur={(e) => guardarConteo(f, e.target.value)}
                        className="w-24 rounded border border-gray-300 bg-white px-2 py-1 text-right text-sm focus:border-azul focus:outline-none"
                      />
                    )}
                  </td>
                  <td className={`${claseTd} ${claseNum} ${f.estado === "SOBRANTE" ? "font-bold text-alerta-texto" : ""}`}>
                    {formatearDiferencia(f.diferencia)}
                  </td>
                  <td className={`${claseTd} ${claseNum}`}>{formatearMoneda(f.costo_unitario)}</td>
                  <td className={`${claseTd} ${claseNum}`}>{formatearMoneda(f.valor)}</td>
                  <td className={`${claseTd} whitespace-nowrap`}>
                    <BadgeEstado estado={f.estado} />
                    {f.estado === "SALIDA" && idPorDependencia.get(f.dependencia) && (
                      <button
                        type="button"
                        className="ml-2 text-xs text-azul underline"
                        onClick={() => alVerSalidas(idPorDependencia.get(f.dependencia))}
                      >
                        ver salidas
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {visibles.length === 0 && <Vacio>No hay materiales con esos filtros.</Vacio>}
        </div>
      </div>

      <aside className="space-y-4">
        <Tarjeta titulo="Totales y resumen">
          <p className="text-xs text-gray-500">Valor total del inventario físico</p>
          <p className="text-2xl font-semibold tabular-nums">{formatearMoneda(totales?.valor_bodega)}</p>
          <p className="mt-1 text-xs text-gray-500">Conteo físico × costo unitario</p>

          <div className="mt-4 border-t border-gray-200 pt-3">
            <p className="text-xs text-gray-500">Valor consumido por dependencias</p>
            <p className="text-lg font-semibold tabular-nums">{formatearMoneda(valorConsumido)}</p>
            <ul className="mt-2 space-y-1 text-xs">
              {consumoPorDependencia.map(([nombre, valor]) => (
                <li key={nombre} className="flex justify-between gap-2">
                  <span className="text-gray-600">{nombre}</span>
                  <span className="tabular-nums">{formatearMoneda(valor)}</span>
                </li>
              ))}
              {consumoPorDependencia.length === 0 && <li className="text-gray-500">Sin salidas este mes.</li>}
            </ul>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 border-t border-gray-200 pt-3 text-sm">
            <div>
              <dt className="text-xs text-gray-500">Unidades facturadas</dt>
              <dd className="tabular-nums">{formatearNumero(totales?.recibido)}</dd>
            </div>
            <div>
              <dt className="text-xs text-gray-500">Salidas diarias</dt>
              <dd className="tabular-nums">{formatearNumero(totales?.despachado)}</dd>
            </div>
          </div>
        </Tarjeta>

        <Tarjeta titulo="Negativos y alertas">
          <p className="text-xs text-gray-500">Negativos acumulados (sin facturar)</p>
          <p className="text-xl font-semibold tabular-nums text-amber-700">
            {formatearNumero(totales?.total_negativos)} uds
          </p>
          <p className="mt-1 text-xs text-gray-500">
            Valen {formatearMoneda(totales?.valor_negativos)}. Se acumulan en Pedidos para el Pedido Mayor.
          </p>

          <div className="mt-4 border-t border-gray-200 pt-3">
            <p className="text-xs text-gray-500">Alertas por sobrante</p>
            <p
              className={`text-xl font-semibold tabular-nums ${
                (totales?.estados.SOBRANTE ?? 0) > 0 ? "text-alerta-texto" : "text-gray-400"
              }`}
            >
              {totales?.estados.SOBRANTE ?? 0}
            </p>
            <p className="mt-1 text-xs text-gray-500">Posible material no facturado o error de registro.</p>
          </div>
        </Tarjeta>

        <Tarjeta titulo="Distribución de estados">
          <ul className="space-y-3">
            {ESTADOS.map((estado) => {
              const cantidad = totales?.estados[estado] ?? 0;
              const porcentaje = filas.length > 0 ? (cantidad / filas.length) * 100 : 0;
              return (
                <li key={estado}>
                  <div className="mb-1 flex justify-between text-xs">
                    <span>{estado === "SALIDA" ? "SALIDA / FALTANTE" : estado}</span>
                    <span className="tabular-nums">
                      {cantidad} · {porcentaje.toFixed(0)}%
                    </span>
                  </div>
                  <div className="h-2 rounded bg-gray-100">
                    <div className={`h-2 rounded ${COLOR_BARRA[estado]}`} style={{ width: `${porcentaje}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        </Tarjeta>
      </aside>
      </div>
    </div>
  );
}

function formatearDiferencia(valor) {
  if (valor === null || valor === undefined) return "—";
  if (Number(valor) === 0) return "0";
  return (Number(valor) > 0 ? "+" : "") + formatearNumero(valor);
}
