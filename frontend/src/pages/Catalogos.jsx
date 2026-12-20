import { useEffect, useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { api, formatearMoneda, formatearNumero } from "../api.js";
import { Campo, Mensaje, Tarjeta, Vacio, claseBoton, claseInput, claseNum, claseTd, claseTh, clasePrimario } from "../components/ui.jsx";

function nombreDe(lista, id) {
  return lista.find((x) => x.id === id)?.nombre ?? "—";
}

export default function Catalogos() {
  const [datos, setDatos] = useState({
    categorias: [],
    proveedores: [],
    productos: [],
    precios: [],
    dependencias: [],
    cuadrillas: [],
  });
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");

  async function cargar() {
    try {
      const [categorias, proveedores, productos, precios, dependencias, cuadrillas] = await Promise.all([
        api.get("/api/categorias"),
        api.get("/api/proveedores"),
        api.get("/api/productos"),
        api.get("/api/precios"),
        api.get("/api/dependencias"),
        api.get("/api/cuadrillas"),
      ]);
      setDatos({ categorias, proveedores, productos, precios, dependencias, cuadrillas });
    } catch (e) {
      setError(e.message);
    }
  }

  useEffect(() => {
    cargar();
  }, []);

  // Devuelve true si se guardó, para que el formulario limpie sus campos.
  async function guardar(metodo, ruta, cuerpo, mensaje) {
    setError("");
    setOk("");
    try {
      if (metodo === "PUT") {
        await api.put(ruta, cuerpo);
      } else {
        await api.post(ruta, cuerpo);
      }
      setOk(mensaje);
      await cargar();
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    }
  }

  async function eliminar(ruta, mensaje) {
    setError("");
    setOk("");
    try {
      await api.del(ruta);
      setOk(mensaje);
      await cargar();
    } catch (e) {
      setError(e.message);
    }
  }

  const opciones = (lista) => lista.map((x) => ({ valor: String(x.id), texto: x.nombre }));
  const opcionesProductos = datos.productos.map((p) => ({ valor: String(p.id), texto: p.nombre }));
  const comun = { guardar, eliminar };

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <div className="space-y-2 xl:col-span-2">
        <Mensaje>{error}</Mensaje>
        <Mensaje tipo="ok">{ok}</Mensaje>
      </div>

      <div className="xl:col-span-2">
        <TarjetaCatalogo
          {...comun}
          titulo="Productos"
          ruta="/api/productos"
          items={datos.productos}
          campos={[
            { clave: "nombre", etiqueta: "Nombre", requerido: true },
            { clave: "categoria_id", etiqueta: "Categoría", requerido: true, opciones: opciones(datos.categorias) },
            { clave: "dependencia_id", etiqueta: "Dependencia", requerido: true, opciones: opciones(datos.dependencias) },
            { clave: "proveedor_id", etiqueta: "Proveedor principal", opciones: opciones(datos.proveedores), textoVacio: "Sin proveedor" },
            { clave: "unidad", etiqueta: "Unidad" },
            { clave: "stock_minimo", etiqueta: "Stock mínimo", tipo: "number", paso: "0.001" },
            { clave: "despacho_mensual", etiqueta: "Despacho mensual", tipo: "number", paso: "0.001" },
          ]}
          columnas={[
            { etiqueta: "Producto", valor: (p) => p.nombre },
            { etiqueta: "Categoría", valor: (p) => nombreDe(datos.categorias, p.categoria_id) },
            { etiqueta: "Dependencia", valor: (p) => nombreDe(datos.dependencias, p.dependencia_id) },
            { etiqueta: "Proveedor", valor: (p) => nombreDe(datos.proveedores, p.proveedor_id) },
            { etiqueta: "Unidad", valor: (p) => p.unidad },
            { etiqueta: "Mínimo", valor: (p) => formatearNumero(p.stock_minimo), numero: true },
            { etiqueta: "Stock facturado", valor: (p) => formatearNumero(p.stock_facturado), numero: true },
            { etiqueta: "Negativos", valor: (p) => formatearNumero(p.cantidad_negativos), numero: true },
            { etiqueta: "Costo promedio", valor: (p) => formatearMoneda(p.costo_promedio), numero: true },
          ]}
          vacio={{ nombre: "", categoria_id: "", dependencia_id: "", proveedor_id: "", unidad: "unidad", stock_minimo: "0", despacho_mensual: "0" }}
          aFormulario={(p) => ({
            nombre: p.nombre,
            categoria_id: String(p.categoria_id),
            dependencia_id: String(p.dependencia_id),
            proveedor_id: p.proveedor_id ? String(p.proveedor_id) : "",
            unidad: p.unidad,
            stock_minimo: String(p.stock_minimo),
            despacho_mensual: String(p.despacho_mensual),
          })}
          aCuerpo={(f) => ({
            nombre: f.nombre,
            categoria_id: Number(f.categoria_id),
            dependencia_id: Number(f.dependencia_id),
            proveedor_id: f.proveedor_id ? Number(f.proveedor_id) : null,
            unidad: f.unidad || "unidad",
            stock_minimo: Number(f.stock_minimo) || 0,
            despacho_mensual: Number(f.despacho_mensual) || 0,
          })}
        />
      </div>

      <TarjetaCatalogo
        {...comun}
        titulo="Proveedores"
        ruta="/api/proveedores"
        items={datos.proveedores}
        campos={[
          { clave: "nombre", etiqueta: "Nombre", requerido: true },
          { clave: "nit", etiqueta: "NIT" },
          { clave: "contrato_ref", etiqueta: "Contrato" },
          { clave: "monto_minimo_pedido", etiqueta: "Mínimo de pedido (COP)", tipo: "number", paso: "0.01" },
          { clave: "contacto", etiqueta: "Contacto" },
          { clave: "telefono", etiqueta: "Teléfono" },
        ]}
        columnas={[
          { etiqueta: "Nombre", valor: (p) => p.nombre },
          { etiqueta: "NIT", valor: (p) => p.nit || "" },
          { etiqueta: "Contrato", valor: (p) => p.contrato_ref || "" },
          { etiqueta: "Mínimo de pedido", valor: (p) => formatearMoneda(p.monto_minimo_pedido), numero: true },
          { etiqueta: "Teléfono", valor: (p) => p.telefono || "" },
        ]}
        vacio={{ nombre: "", nit: "", contrato_ref: "", monto_minimo_pedido: "0", contacto: "", telefono: "" }}
        aFormulario={(p) => ({
          nombre: p.nombre,
          nit: p.nit || "",
          contrato_ref: p.contrato_ref || "",
          monto_minimo_pedido: String(p.monto_minimo_pedido ?? 0),
          contacto: p.contacto || "",
          telefono: p.telefono || "",
        })}
        aCuerpo={(f) => ({
          nombre: f.nombre,
          nit: f.nit || null,
          contrato_ref: f.contrato_ref || null,
          monto_minimo_pedido: Number(f.monto_minimo_pedido) || 0,
          contacto: f.contacto || null,
          telefono: f.telefono || null,
        })}
      />

      <TarjetaCatalogo
        {...comun}
        titulo="Precios por proveedor"
        ruta="/api/precios"
        items={datos.precios}
        alta={{ metodo: "PUT", ruta: "/api/precios" }}
        mensajeAlta="Precio guardado"
        editable={false}
        aTexto={(p) => `${nombreDe(datos.productos, p.producto_id)} con ${nombreDe(datos.proveedores, p.proveedor_id)}`}
        campos={[
          { clave: "producto_id", etiqueta: "Producto", requerido: true, opciones: opcionesProductos },
          { clave: "proveedor_id", etiqueta: "Proveedor", requerido: true, opciones: opciones(datos.proveedores) },
          { clave: "costo_unitario", etiqueta: "Costo unitario", tipo: "number", paso: "0.01", requerido: true },
        ]}
        columnas={[
          { etiqueta: "Producto", valor: (p) => nombreDe(datos.productos, p.producto_id) },
          { etiqueta: "Proveedor", valor: (p) => nombreDe(datos.proveedores, p.proveedor_id) },
          { etiqueta: "Costo unitario", valor: (p) => formatearMoneda(p.costo_unitario), numero: true },
        ]}
        vacio={{ producto_id: "", proveedor_id: "", costo_unitario: "" }}
        aFormulario={() => ({ producto_id: "", proveedor_id: "", costo_unitario: "" })}
        aCuerpo={(f) => ({
          producto_id: Number(f.producto_id),
          proveedor_id: Number(f.proveedor_id),
          costo_unitario: Number(f.costo_unitario),
        })}
      />

      <TarjetaCatalogo
        {...comun}
        titulo="Categorías"
        ruta="/api/categorias"
        items={datos.categorias}
        campos={[{ clave: "nombre", etiqueta: "Nombre", requerido: true }]}
        columnas={[{ etiqueta: "Nombre", valor: (c) => c.nombre }]}
        vacio={{ nombre: "" }}
        aFormulario={(c) => ({ nombre: c.nombre })}
        aCuerpo={(f) => ({ nombre: f.nombre })}
      />

      <TarjetaCatalogo
        {...comun}
        titulo="Dependencias"
        ruta="/api/dependencias"
        items={datos.dependencias}
        campos={[
          { clave: "nombre", etiqueta: "Nombre", requerido: true },
          { clave: "descripcion", etiqueta: "Descripción" },
        ]}
        columnas={[
          { etiqueta: "Nombre", valor: (d) => d.nombre },
          { etiqueta: "Descripción", valor: (d) => d.descripcion || "" },
        ]}
        vacio={{ nombre: "", descripcion: "" }}
        aFormulario={(d) => ({ nombre: d.nombre, descripcion: d.descripcion || "" })}
        aCuerpo={(f) => ({ nombre: f.nombre, descripcion: f.descripcion || null })}
      />

      <TarjetaCatalogo
        {...comun}
        titulo="Cuadrillas"
        ruta="/api/cuadrillas"
        items={datos.cuadrillas}
        campos={[
          { clave: "nombre", etiqueta: "Nombre", requerido: true },
          { clave: "dependencia_id", etiqueta: "Dependencia", opciones: opciones(datos.dependencias), textoVacio: "Sin dependencia" },
        ]}
        columnas={[
          { etiqueta: "Cuadrilla", valor: (c) => c.nombre },
          { etiqueta: "Dependencia", valor: (c) => nombreDe(datos.dependencias, c.dependencia_id) },
        ]}
        vacio={{ nombre: "", dependencia_id: "" }}
        aFormulario={(c) => ({ nombre: c.nombre, dependencia_id: c.dependencia_id ? String(c.dependencia_id) : "" })}
        aCuerpo={(f) => ({ nombre: f.nombre, dependencia_id: f.dependencia_id ? Number(f.dependencia_id) : null })}
      />
    </div>
  );
}

// Tarjeta genérica: formulario de alta/edición y tabla con botones Editar y Eliminar.
function TarjetaCatalogo({
  titulo,
  ruta,
  items,
  campos,
  columnas,
  vacio,
  aFormulario,
  aCuerpo,
  aTexto = (item) => item.nombre,
  alta = { metodo: "POST", ruta },
  mensajeAlta = "Registro guardado",
  editable = true,
  guardar,
  eliminar,
}) {
  const [form, setForm] = useState(vacio);
  const [editandoId, setEditandoId] = useState(null);

  function editar(item) {
    setEditandoId(item.id);
    setForm(aFormulario(item));
  }

  function cancelar() {
    setEditandoId(null);
    setForm(vacio);
  }

  async function enviar(evento) {
    evento.preventDefault();
    const cuerpo = aCuerpo(form);
    const exito = editandoId
      ? await guardar("PUT", `${ruta}/${editandoId}`, cuerpo, "Registro actualizado")
      : await guardar(alta.metodo, alta.ruta, cuerpo, mensajeAlta);
    if (exito) cancelar();
  }

  async function borrar(item) {
    if (!window.confirm(`¿Eliminar "${aTexto(item)}"? Esta acción no se puede deshacer.`)) return;
    await eliminar(`${ruta}/${item.id}`, "Registro eliminado");
  }

  return (
    <Tarjeta titulo={titulo}>
      <form onSubmit={enviar} className="mb-4 flex flex-wrap items-end gap-3">
        {campos.map((c) => (
          <Campo key={c.clave} etiqueta={c.etiqueta}>
            {c.opciones ? (
              <select
                className={claseInput}
                value={form[c.clave]}
                onChange={(e) => setForm({ ...form, [c.clave]: e.target.value })}
                required={c.requerido}
              >
                <option value="">{c.textoVacio ?? "Seleccionar…"}</option>
                {c.opciones.map((o) => (
                  <option key={o.valor} value={o.valor}>{o.texto}</option>
                ))}
              </select>
            ) : (
              <input
                className={claseInput}
                type={c.tipo ?? "text"}
                step={c.paso}
                min={c.tipo === "number" ? "0" : undefined}
                value={form[c.clave]}
                onChange={(e) => setForm({ ...form, [c.clave]: e.target.value })}
                required={c.requerido}
              />
            )}
          </Campo>
        ))}
        <div className="flex gap-2">
          <button className={clasePrimario} type="submit">
            {editandoId ? "Guardar cambios" : "Agregar"}
          </button>
          {editandoId && (
            <button type="button" className={claseBoton} onClick={cancelar}>
              Cancelar
            </button>
          )}
        </div>
      </form>

      {items.length === 0 ? (
        <Vacio>No hay registros.</Vacio>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                {columnas.map((c) => (
                  <th key={c.etiqueta} className={`${claseTh} ${c.numero ? "text-right" : ""}`}>{c.etiqueta}</th>
                ))}
                <th className={claseTh} />
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} className="odd:bg-white even:bg-zebra">
                  {columnas.map((c) => (
                    <td key={c.etiqueta} className={`${claseTd} ${c.numero ? claseNum : ""}`}>{c.valor(item)}</td>
                  ))}
                  <td className={`${claseTd} whitespace-nowrap text-right`}>
                    {editable && (
                      <button type="button" title="Editar" className="mr-2 text-gray-600 hover:text-azul" onClick={() => editar(item)}>
                        <Pencil size={15} />
                      </button>
                    )}
                    <button type="button" title="Eliminar" className="text-gray-600 hover:text-red-700" onClick={() => borrar(item)}>
                      <Trash2 size={15} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Tarjeta>
  );
}
