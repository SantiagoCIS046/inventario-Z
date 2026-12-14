import { useEffect, useMemo, useState } from "react";
import { Download, PackagePlus, Plus } from "lucide-react";
import { api, descargarCsv, formatearMoneda, formatearNumero, periodoActual } from "../api.js";
import {
  BadgeEstado,
  Campo,
  Mensaje,
  Tarjeta,
  Vacio,
  claseBoton,
  claseInput,
  claseNum,
  claseTd,
  claseTh,
  clasePrimario,
  unicos,
} from "../components/ui.jsx";

const ESTADOS = ["OK", "SALIDA", "SOBRANTE", "PENDIENTE"];
const COLOR_BARRA = {
  OK: "bg-ok-texto",
  SALIDA: "bg-salida-texto",
  SOBRANTE: "bg-alerta-texto",
  PENDIENTE: "bg-gray-400",
};
const FILTROS_VACIOS = { area: "", categoria: "", proveedor: "", texto: "" };

export default function InventarioMensual({ alIrCatalogos }) {
  const [periodo, setPeriodo] = useState(periodoActual());
  const [datos, setDatos] = useState(null);
  const [filtros, setFiltros] = useState(FILTROS_VACIOS);
  const [entradaAbierta, setEntradaAbierta] = useState(false);
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");

  async function cargar() {
    try {
      setDatos(await api.get(`/api/inventario?mes=${periodo}`));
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
  const areas = useMemo(() => unicos(filas.map((f) => f.area)), [datos]);
  const categorias = useMemo(() => unicos(filas.map((f) => f.categoria)), [datos]);
  const proveedores = useMemo(() => unicos(filas.map((f) => f.proveedor)), [datos]);

  const visibles = filas.filter(
    (f) =>
      (!filtros.area || f.area === filtros.area) &&
      (!filtros.categoria || f.categoria === filtros.categoria) &&
      (!filtros.proveedor || f.proveedor === filtros.proveedor) &&
      (!filtros.texto || f.nombre.toLowerCase().includes(filtros.texto.toLowerCase()))
  );

  const maximoEstado = Math.max(1, ...ESTADOS.map((e) => totales?.estados[e] ?? 0));
  const bajoMinimo = filas.filter((f) => f.bajo_minimo).length;

  // Guarda el conteo físico al salir del campo. Si no cambió, no hace nada.
  async function guardarConteo(fila, texto) {
    if (texto === "" || Number(texto) === fila.conteo_fisico) return;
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

  function exportar() {
    descargarCsv(
      `resumen-inventario-${periodo}.csv`,
      ["#", "Área", "Categoría", "Proveedor", "Producto", "Unidad", "Recibido", "Despachado", "Stock teórico", "Conteo físico", "Diferencia", "Costo unitario", "Total (COP)", "Estado"],
      visibles.map((f, i) => [
        i + 1,
        f.area ?? "",
        f.categoria,
        f.proveedor ?? "",
        f.nombre,
        f.unidad,
        f.recibido,
        f.despachado,
        f.stock_teorico,
        f.conteo_fisico ?? "",
        f.diferencia ?? "",
        f.costo_unitario ?? "",
        f.valor ?? "",
        f.estado,
      ])
    );
  }

  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_280px]">
      <div className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-end gap-3 rounded-lg bg-white p-3 shadow-sm ring-1 ring-gray-200">
          <Campo etiqueta="Mes">
            <input
              type="month"
              className={claseInput}
              value={periodo}
              onChange={(e) => e.target.value && setPeriodo(e.target.value)}
            />
          </Campo>
          <Campo etiqueta="Área">
            <select className={claseInput} value={filtros.area} onChange={(e) => setFiltros({ ...filtros, area: e.target.value })}>
              <option value="">Todas</option>
              {areas.map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
          </Campo>
          <Campo etiqueta="Categoría">
            <select className={claseInput} value={filtros.categoria} onChange={(e) => setFiltros({ ...filtros, categoria: e.target.value })}>
              <option value="">Todas</option>
              {categorias.map((c) => (
                <option key={c}>{c}</option>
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
          <Campo etiqueta="Buscar producto">
            <input
              className={claseInput}
              placeholder="Escribe un nombre…"
              value={filtros.texto}
              onChange={(e) => setFiltros({ ...filtros, texto: e.target.value })}
            />
          </Campo>
          <div className="ml-auto flex flex-wrap gap-2">
            <button type="button" className={claseBoton} onClick={() => setEntradaAbierta(!entradaAbierta)}>
              <PackagePlus size={16} /> Entrada
            </button>
            <button type="button" className={claseBoton} onClick={alIrCatalogos}>
              <Plus size={16} /> Nuevo producto
            </button>
            <button type="button" className={claseBoton} onClick={exportar} disabled={visibles.length === 0}>
              <Download size={16} /> Exportar resumen
            </button>
          </div>
        </div>

        <Mensaje>{error}</Mensaje>
        <Mensaje tipo="ok">{ok}</Mensaje>

        {entradaAbierta && (
          <FormularioEntrada
            productos={filas}
            alGuardar={() => {
              setEntradaAbierta(false);
              setOk("Entrada registrada");
              cargar();
            }}
            alCancelar={() => setEntradaAbierta(false)}
          />
        )}

        <div className="overflow-x-auto rounded-lg bg-white shadow-sm ring-1 ring-gray-200">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className={claseTh}>#</th>
                <th className={claseTh}>Área / Categoría</th>
                <th className={claseTh}>Proveedor</th>
                <th className={claseTh}>Producto</th>
                <th className={`${claseTh} text-right`}>Recibido</th>
                <th className={`${claseTh} text-right`}>Despachado</th>
                <th className={`${claseTh} text-right`}>Stock teórico</th>
                <th className={`${claseTh} text-right`}>Conteo físico</th>
                <th className={`${claseTh} text-right`}>Diferencia</th>
                <th className={`${claseTh} text-right`}>Costo unit.</th>
                <th className={`${claseTh} text-right`}>Total (COP)</th>
                <th className={claseTh}>Estado</th>
              </tr>
            </thead>
            <tbody>
              {visibles.map((f, i) => (
                <tr key={f.producto_id} className="odd:bg-white even:bg-zebra hover:bg-blue-50/60">
                  <td className={`${claseTd} text-gray-400`}>{i + 1}</td>
                  <td className={claseTd}>
                    <div className="text-xs font-medium">{f.area ?? "Sin área"}</div>
                    <div className="text-xs text-gray-500">{f.categoria}</div>
                  </td>
                  <td className={claseTd}>{f.proveedor ?? "—"}</td>
                  <td className={`${claseTd} font-medium`}>
                    {f.nombre}
                    {f.bajo_minimo && <span className="ml-2 text-[10px] font-semibold text-amber-700">MÍNIMO</span>}
                  </td>
                  <td className={`${claseTd} ${claseNum}`}>{formatearNumero(f.recibido)}</td>
                  <td className={`${claseTd} ${claseNum}`}>{formatearNumero(f.despachado)}</td>
                  <td className={`${claseTd} ${claseNum}`}>{formatearNumero(f.stock_teorico)}</td>
                  <td className={claseTd}>
                    <input
                      key={`${periodo}-${f.producto_id}-${f.conteo_fisico}`}
                      type="number"
                      min="0"
                      step="0.001"
                      defaultValue={f.conteo_fisico ?? ""}
                      onBlur={(e) => guardarConteo(f, e.target.value)}
                      className="w-24 rounded border border-gray-300 bg-white px-2 py-1 text-right text-sm focus:border-azul focus:outline-none"
                    />
                  </td>
                  <td
                    className={`${claseTd} ${claseNum} ${f.estado === "SOBRANTE" ? "font-bold text-alerta-texto" : ""}`}
                  >
                    {formatearDiferencia(f.diferencia)}
                  </td>
                  <td className={`${claseTd} ${claseNum}`}>{formatearMoneda(f.costo_unitario)}</td>
                  <td className={`${claseTd} ${claseNum}`}>{formatearMoneda(f.valor)}</td>
                  <td className={claseTd}>
                    <BadgeEstado estado={f.estado} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {visibles.length === 0 && <Vacio>No hay productos con esos filtros.</Vacio>}
        </div>
      </div>

      <aside className="space-y-4">
        <Tarjeta titulo="Valor del inventario">
          <p className="text-2xl font-semibold tabular-nums">{formatearMoneda(totales?.valor)}</p>
          <p className="mt-1 text-xs text-gray-500">Cantidad × costo del último pedido</p>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-xs text-gray-500">Recibido</dt>
              <dd className="tabular-nums">{formatearNumero(totales?.recibido)}</dd>
            </div>
            <div>
              <dt className="text-xs text-gray-500">Despachado</dt>
              <dd className="tabular-nums">{formatearNumero(totales?.despachado)}</dd>
            </div>
            <div>
              <dt className="text-xs text-gray-500">Bajo mínimo</dt>
              <dd className="tabular-nums">{bajoMinimo}</dd>
            </div>
            <div>
              <dt className="text-xs text-gray-500">Alertas (sobrante)</dt>
              <dd className="font-semibold tabular-nums text-alerta-texto">{totales?.estados.SOBRANTE ?? 0}</dd>
            </div>
          </dl>
        </Tarjeta>

        <Tarjeta titulo="Estado del conteo">
          <ul className="space-y-3">
            {ESTADOS.map((estado) => {
              const cantidad = totales?.estados[estado] ?? 0;
              return (
                <li key={estado}>
                  <div className="mb-1 flex justify-between text-xs">
                    <span>{estado}</span>
                    <span className="tabular-nums">{cantidad}</span>
                  </div>
                  <div className="h-2 rounded bg-gray-100">
                    <div className={`h-2 rounded ${COLOR_BARRA[estado]}`} style={{ width: `${(cantidad / maximoEstado) * 100}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        </Tarjeta>
      </aside>
    </div>
  );
}

function formatearDiferencia(valor) {
  if (valor === null || valor === undefined) return "—";
  if (valor === 0) return "0";
  return (valor > 0 ? "+" : "") + formatearNumero(valor);
}

// Registra una entrada de bodega. Si no se indica costo, el backend usa el precio del proveedor.
function FormularioEntrada({ productos, alGuardar, alCancelar }) {
  const vacio = { producto_id: "", proveedor_id: "", cantidad: "", costo_unitario: "", observacion: "" };
  const [form, setForm] = useState(vacio);
  const [proveedores, setProveedores] = useState([]);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api.get("/api/proveedores").then(setProveedores).catch((e) => setError(e.message));
  }, []);

  async function enviar(evento) {
    evento.preventDefault();
    setError("");
    setEnviando(true);
    try {
      await api.post("/api/movimientos", {
        producto_id: Number(form.producto_id),
        tipo: "entrada",
        cantidad: Number(form.cantidad),
        proveedor_id: form.proveedor_id ? Number(form.proveedor_id) : null,
        costo_unitario: form.costo_unitario ? Number(form.costo_unitario) : null,
        observacion: form.observacion || null,
      });
      setForm(vacio);
      alGuardar();
    } catch (e) {
      setError(e.message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Tarjeta titulo="Registrar entrada a bodega">
      <form onSubmit={enviar} className="grid gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Campo etiqueta="Producto" className="md:col-span-2">
          <select className={claseInput} required value={form.producto_id} onChange={(e) => setForm({ ...form, producto_id: e.target.value })}>
            <option value="">Seleccionar…</option>
            {productos.map((p) => (
              <option key={p.producto_id} value={p.producto_id}>{p.nombre}</option>
            ))}
          </select>
        </Campo>
        <Campo etiqueta="Proveedor">
          <select className={claseInput} value={form.proveedor_id} onChange={(e) => setForm({ ...form, proveedor_id: e.target.value })}>
            <option value="">Sin proveedor</option>
            {proveedores.map((p) => (
              <option key={p.id} value={p.id}>{p.nombre}</option>
            ))}
          </select>
        </Campo>
        <Campo etiqueta="Cantidad">
          <input type="number" min="0.001" step="0.001" required className={claseInput} value={form.cantidad} onChange={(e) => setForm({ ...form, cantidad: e.target.value })} />
        </Campo>
        <Campo etiqueta="Costo unitario (opcional)">
          <input type="number" min="0" step="0.01" className={claseInput} placeholder="Del precio" value={form.costo_unitario} onChange={(e) => setForm({ ...form, costo_unitario: e.target.value })} />
        </Campo>
        <Campo etiqueta="Observación">
          <input className={claseInput} value={form.observacion} onChange={(e) => setForm({ ...form, observacion: e.target.value })} />
        </Campo>
        <div className="flex items-end gap-2 md:col-span-3 xl:col-span-6">
          <button type="submit" className={clasePrimario} disabled={enviando}>Registrar entrada</button>
          <button type="button" className={claseBoton} onClick={alCancelar}>Cancelar</button>
        </div>
      </form>
      <div className="mt-3">
        <Mensaje>{error}</Mensaje>
      </div>
    </Tarjeta>
  );
}
