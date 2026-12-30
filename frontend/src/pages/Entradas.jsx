import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, FileText, Plus, Save, Trash2 } from "lucide-react";
import {
  TASA_IVA,
  buscarSugerencias,
  calcularTotales,
  formatearDinero,
  formatearNumero,
  hoyISO,
  nuevoId,
  registrarFactura,
  subtotalLinea,
  useAlmacen,
  validarFactura,
} from "../almacen.js";
import { Tarjeta, claseBoton, claseTh, clasePrimario } from "../components/ui.jsx";

// Celdas editables en orden: Tab y Enter recorren la planilla en este orden.
const COLUMNAS = ["codigo", "nombre", "unidad", "cantidad", "costo"];

const ETIQUETAS = {
  codigo: "Código",
  nombre: "Producto",
  unidad: "Unidad",
  cantidad: "Cantidad",
  costo: "Costo unitario",
};

const PROVEEDOR_EJEMPLO = "Ferretería El Tubo S.A.S.";

const claseCabecera = (conError) =>
  `w-full rounded border bg-white px-2 py-1.5 text-sm focus:border-azul focus:outline-none ${
    conError ? "border-alerta-texto bg-alerta" : "border-gray-300"
  }`;

const claseCelda =
  "w-full bg-transparent px-2 py-1.5 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-inset focus:ring-azul";

const claseTdPlanilla = "relative border border-gray-200 p-0 align-middle";

function filaVacia() {
  return { id: nuevoId(), codigo: "", nombre: "", unidad: "", cantidad: "", costo: "" };
}

function cabeceraVacia() {
  return { numero: "", proveedor: "", fecha: hoyISO(), observaciones: "", aplicaIva: false };
}

export default function Entradas({ notificar, alGuardar }) {
  const { productos, facturas } = useAlmacen();
  const [cabecera, setCabecera] = useState(cabeceraVacia);
  const [filas, setFilas] = useState(() => [filaVacia()]);
  const [errores, setErrores] = useState([]);
  const [sugerencia, setSugerencia] = useState(null); // { filaId, campo, indice }
  const [enfocar, setEnfocar] = useState(null); // { clave } celda que debe recibir el cursor
  const celdas = useRef({});

  const totales = useMemo(() => calcularTotales(filas, cabecera.aplicaIva), [filas, cabecera.aplicaIva]);

  const filaSugerida = sugerencia ? filas.find((f) => f.id === sugerencia.filaId) : undefined;
  const sugerencias = filaSugerida
    ? buscarSugerencias(productos, sugerencia.campo, filaSugerida[sugerencia.campo])
    : [];

  // Después de un intento fallido, los errores se recalculan al corregir las filas.
  useEffect(() => {
    if (errores.length > 0) setErrores(validarFactura(cabecera, filas));
  }, [cabecera, filas]);

  useEffect(() => {
    if (!enfocar) return;
    const celda = celdas.current[enfocar.clave];
    if (celda) {
      celda.focus();
      celda.select?.();
    }
  }, [enfocar]);

  function actualizarCabecera(campo, valor) {
    setCabecera((previa) => ({ ...previa, [campo]: valor }));
  }

  function actualizarFila(filaId, campo, valor) {
    setFilas((actuales) => actuales.map((f) => (f.id === filaId ? { ...f, [campo]: valor } : f)));
  }

  function irA(filaId, columna) {
    setEnfocar({ clave: `${filaId}:${columna}` });
  }

  // Enter avanza a la celda siguiente; en la última celda de la última fila agrega una fila vacía.
  function avanzar(indice, columna) {
    const posicion = COLUMNAS.indexOf(columna);
    if (posicion < COLUMNAS.length - 1) return irA(filas[indice].id, COLUMNAS[posicion + 1]);
    if (indice < filas.length - 1) return irA(filas[indice + 1].id, COLUMNAS[0]);
    const nueva = filaVacia();
    setFilas((actuales) => [...actuales, nueva]);
    irA(nueva.id, COLUMNAS[0]);
  }

  // Al elegir un producto se copian código, nombre, unidad y último costo; el cursor pasa a la cantidad.
  function seleccionarProducto(filaId, producto) {
    setFilas((actuales) =>
      actuales.map((f) =>
        f.id === filaId
          ? {
              ...f,
              codigo: producto.codigo,
              nombre: producto.nombre,
              unidad: producto.unidad,
              costo: String(producto.costoUnitario),
            }
          : f
      )
    );
    setSugerencia(null);
    irA(filaId, "cantidad");
  }

  function alTeclear(evento, indice, columna) {
    const fila = filas[indice];
    const hayLista =
      sugerencia && sugerencia.filaId === fila.id && sugerencia.campo === columna && sugerencias.length > 0;

    if (hayLista) {
      if (evento.key === "ArrowDown" || evento.key === "ArrowUp") {
        evento.preventDefault();
        const paso = evento.key === "ArrowDown" ? 1 : -1;
        setSugerencia((s) => ({ ...s, indice: (s.indice + paso + sugerencias.length) % sugerencias.length }));
        return;
      }
      if (evento.key === "Escape") {
        setSugerencia(null);
        return;
      }
      if (evento.key === "Enter") {
        evento.preventDefault();
        seleccionarProducto(fila.id, sugerencias[sugerencia.indice] ?? sugerencias[0]);
        return;
      }
    }

    if (evento.key === "Enter") {
      evento.preventDefault();
      avanzar(indice, columna);
    }
  }

  function alCambiarTexto(fila, campo, valor) {
    actualizarFila(fila.id, campo, valor);
    setSugerencia({ filaId: fila.id, campo, indice: 0 });
  }

  function agregarFila() {
    const nueva = filaVacia();
    setFilas((actuales) => [...actuales, nueva]);
    irA(nueva.id, "codigo");
  }

  function eliminarFila(filaId) {
    setFilas((actuales) => {
      const restantes = actuales.filter((f) => f.id !== filaId);
      return restantes.length > 0 ? restantes : [filaVacia()];
    });
    setSugerencia((s) => (s && s.filaId === filaId ? null : s));
  }

  function cargarEjemplo() {
    const numeroDe = (k) => `EJ-${String(k).padStart(3, "0")}`;
    let n = facturas.length + 1;
    while (facturas.some((f) => f.numero.toLowerCase() === numeroDe(n).toLowerCase())) n += 1;

    setCabecera({
      numero: numeroDe(n),
      proveedor: PROVEEDOR_EJEMPLO,
      fecha: hoyISO(),
      observaciones: "Factura de ejemplo para pruebas",
      aplicaIva: true,
    });
    setFilas([
      { ...filaVacia(), codigo: "ACU-001", nombre: 'Tubería PVC 1/2" x 6 m', unidad: "Und", cantidad: "10", costo: "12800" },
      { ...filaVacia(), nombre: 'Válvula de bola 1"', unidad: "Und", cantidad: "5", costo: "9500" },
      { ...filaVacia(), codigo: "ACU-004", nombre: "Cinta teflón", unidad: "Rollo", cantidad: "24", costo: "1100" },
    ]);
    setErrores([]);
  }

  function guardar() {
    const hallados = validarFactura(cabecera, filas);
    setErrores(hallados);
    if (hallados.length > 0) {
      notificar("error", hallados[0].mensaje);
      return;
    }

    try {
      const resultado = registrarFactura(cabecera, filas);
      notificar(
        "ok",
        `Factura ${resultado.factura.numero} guardada: ${resultado.actualizados} producto(s) actualizado(s) y ${resultado.nuevos} nuevo(s).`
      );
      setCabecera(cabeceraVacia());
      setFilas([filaVacia()]);
      setErrores([]);
      alGuardar(resultado.codigos);
    } catch (error) {
      notificar("error", error.message);
    }
  }

  const filasConError = new Set(errores.map((e) => e.filaId).filter(Boolean));
  const campoConError = (campo) => errores.some((e) => e.campo === campo);

  // Input de una celda de la planilla. Código y producto muestran sugerencias del inventario.
  function celda(fila, indice, columna) {
    const numerica = columna === "cantidad" || columna === "costo";
    const textual = columna === "codigo" || columna === "nombre";
    return (
      <input
        ref={(el) => {
          celdas.current[`${fila.id}:${columna}`] = el;
        }}
        type={numerica ? "number" : "text"}
        min={numerica ? "0" : undefined}
        step={numerica ? "any" : undefined}
        value={fila[columna]}
        aria-label={`${ETIQUETAS[columna]} fila ${indice + 1}`}
        onChange={(e) =>
          textual ? alCambiarTexto(fila, columna, e.target.value) : actualizarFila(fila.id, columna, e.target.value)
        }
        onFocus={() => {
          if (textual) setSugerencia({ filaId: fila.id, campo: columna, indice: 0 });
        }}
        onBlur={() => {
          if (textual) setSugerencia(null);
        }}
        onKeyDown={(e) => alTeclear(e, indice, columna)}
        className={claseCelda}
      />
    );
  }

  // Lista de sugerencias bajo la celda activa. Se elige con clic (sin quitar el foco) o con Enter.
  function desplegable(fila) {
    return (
      <ul
        role="listbox"
        className="absolute left-0 top-full z-30 mt-0.5 max-h-64 w-96 overflow-auto rounded-md bg-white py-1 text-sm shadow-lg ring-1 ring-gray-200"
      >
        {sugerencias.map((producto, i) => (
          <li
            key={producto.codigo}
            role="option"
            aria-selected={i === sugerencia.indice}
            onMouseDown={(e) => {
              e.preventDefault();
              seleccionarProducto(fila.id, producto);
            }}
            className={`cursor-pointer px-3 py-1.5 ${i === sugerencia.indice ? "bg-cabecera" : "hover:bg-gray-50"}`}
          >
            <span className="font-medium text-gray-900">{producto.codigo}</span> · {producto.nombre}
            <span className="block text-xs text-gray-500">
              Stock {formatearNumero(producto.stock)} {producto.unidad} · último costo{" "}
              {formatearDinero(producto.costoUnitario)}
            </span>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <header>
        <h1 className="text-2xl font-semibold text-gray-900">Entradas de facturas</h1>
        <p className="text-sm text-gray-500">
          Digite la factura en la planilla. Use Tab o Enter para moverse entre celdas; al escribir un código o un producto
          aparecen sugerencias del inventario.
        </p>
      </header>

      <Tarjeta titulo="Encabezado de la factura">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
          <label className="flex flex-col gap-1 text-xs font-medium text-gray-600">
            Número de factura *
            <input
              type="text"
              value={cabecera.numero}
              onChange={(e) => actualizarCabecera("numero", e.target.value)}
              className={claseCabecera(campoConError("numero"))}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-gray-600">
            Proveedor *
            <input
              type="text"
              value={cabecera.proveedor}
              onChange={(e) => actualizarCabecera("proveedor", e.target.value)}
              className={claseCabecera(campoConError("proveedor"))}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-gray-600">
            Fecha de emisión *
            <input
              type="date"
              value={cabecera.fecha}
              onChange={(e) => actualizarCabecera("fecha", e.target.value)}
              className={claseCabecera(campoConError("fecha"))}
            />
          </label>
          <label className="flex items-center gap-2 self-end rounded border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={cabecera.aplicaIva}
              onChange={(e) => actualizarCabecera("aplicaIva", e.target.checked)}
              className="h-4 w-4 accent-azul"
            />
            Aplicar IVA ({TASA_IVA * 100}%)
          </label>
        </div>
        <label className="mt-4 flex flex-col gap-1 text-xs font-medium text-gray-600">
          Observaciones
          <textarea
            rows={2}
            value={cabecera.observaciones}
            onChange={(e) => actualizarCabecera("observaciones", e.target.value)}
            className={claseCabecera(false)}
          />
        </label>
      </Tarjeta>

      <Tarjeta
        titulo="Productos de la factura"
        acciones={
          <>
            <button type="button" onClick={agregarFila} className={claseBoton}>
              <Plus size={14} /> Agregar fila
            </button>
            <button type="button" onClick={cargarEjemplo} className={claseBoton}>
              <FileText size={14} /> Cargar factura de ejemplo
            </button>
          </>
        }
      >
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className={claseTh}>Código / SKU</th>
              <th className={claseTh}>Producto / Descripción</th>
              <th className={claseTh}>Unidad</th>
              <th className={`${claseTh} text-right`}>Cantidad</th>
              <th className={`${claseTh} text-right`}>Costo unitario</th>
              <th className={`${claseTh} text-right`}>Subtotal</th>
              <th className={claseTh}>
                <span className="sr-only">Eliminar</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {filas.map((fila, indice) => {
              const hayLista = (campo) =>
                sugerencia && sugerencia.filaId === fila.id && sugerencia.campo === campo && sugerencias.length > 0;
              return (
                <tr key={fila.id} className={filasConError.has(fila.id) ? "bg-alerta/60" : "odd:bg-white even:bg-zebra"}>
                  <td className={claseTdPlanilla}>
                    {celda(fila, indice, "codigo")}
                    {hayLista("codigo") && desplegable(fila)}
                  </td>
                  <td className={claseTdPlanilla}>
                    {celda(fila, indice, "nombre")}
                    {hayLista("nombre") && desplegable(fila)}
                  </td>
                  <td className={claseTdPlanilla}>{celda(fila, indice, "unidad")}</td>
                  <td className={claseTdPlanilla}>{celda(fila, indice, "cantidad")}</td>
                  <td className={claseTdPlanilla}>{celda(fila, indice, "costo")}</td>
                  <td className="border border-gray-200 px-3 py-1.5 text-right text-sm tabular-nums">
                    {formatearDinero(subtotalLinea(fila))}
                  </td>
                  <td className="border border-gray-200 px-1 text-center">
                    <button
                      type="button"
                      onClick={() => eliminarFila(fila.id)}
                      aria-label={`Eliminar fila ${indice + 1}`}
                      title="Eliminar fila"
                      className="rounded p-1.5 text-gray-400 hover:bg-alerta hover:text-alerta-texto"
                    >
                      <Trash2 size={16} />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {errores.length > 0 && (
          <div className="mt-4 rounded-lg bg-alerta px-4 py-3 text-sm text-alerta-texto">
            <p className="mb-1 flex items-center gap-2 font-semibold">
              <AlertTriangle size={16} /> Revise antes de guardar:
            </p>
            <ul className="list-disc space-y-0.5 pl-6">
              {errores.map((e, i) => (
                <li key={i}>{e.mensaje}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
          <dl className="grid min-w-[280px] grid-cols-[auto_1fr] gap-x-6 gap-y-1 rounded-lg bg-white px-4 py-3 text-sm ring-1 ring-gray-200">
            <dt className="text-gray-600">Subtotal</dt>
            <dd className="text-right tabular-nums">{formatearDinero(totales.subtotal)}</dd>
            <dt className="text-gray-600">IVA ({TASA_IVA * 100}%)</dt>
            <dd className="text-right tabular-nums">
              {cabecera.aplicaIva ? formatearDinero(totales.iva) : "No aplica"}
            </dd>
            <dt className="border-t border-gray-200 pt-1 font-semibold text-gray-900">Total</dt>
            <dd className="border-t border-gray-200 pt-1 text-right text-base font-semibold tabular-nums text-gray-900">
              {formatearDinero(totales.total)}
            </dd>
          </dl>

          <button type="button" onClick={guardar} className={`${clasePrimario} px-4 py-2.5`}>
            <Save size={16} /> Guardar Entrada e Impactar Inventario
          </button>
        </div>
      </Tarjeta>
    </div>
  );
}
