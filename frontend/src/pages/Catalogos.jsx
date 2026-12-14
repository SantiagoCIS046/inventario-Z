import { useEffect, useState } from "react";
import { api, formatearMoneda } from "../api.js";

function nombreDe(lista, id) {
  return lista.find((x) => x.id === id)?.nombre ?? "—";
}

export default function Catalogos() {
  const [datos, setDatos] = useState({
    categorias: [],
    proveedores: [],
    productos: [],
    precios: [],
    areas: [],
    cuadrillas: [],
  });
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");

  async function cargar() {
    const [categorias, proveedores, productos, precios, areas, cuadrillas] = await Promise.all([
      api.get("/api/categorias"),
      api.get("/api/proveedores"),
      api.get("/api/productos"),
      api.get("/api/precios"),
      api.get("/api/areas"),
      api.get("/api/cuadrillas"),
    ]);
    setDatos({ categorias, proveedores, productos, precios, areas, cuadrillas });
  }

  useEffect(() => {
    cargar().catch((e) => setError(e.message));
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

  const opcionesCategorias = datos.categorias.map((c) => ({ valor: String(c.id), texto: c.nombre }));
  const opcionesProductos = datos.productos.map((p) => ({ valor: String(p.id), texto: p.nombre }));
  const opcionesProveedores = datos.proveedores.map((p) => ({ valor: String(p.id), texto: p.nombre }));
  const opcionesAreas = datos.areas.map((a) => ({ valor: String(a.id), texto: a.nombre }));

  const comun = { guardar, eliminar };

  return (
    <>
      {error && <p className="mensaje-error">{error}</p>}
      {ok && <p className="mensaje-ok">{ok}</p>}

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
        titulo="Proveedores"
        ruta="/api/proveedores"
        items={datos.proveedores}
        campos={[
          { clave: "nombre", etiqueta: "Nombre", requerido: true },
          { clave: "contacto", etiqueta: "Contacto" },
          { clave: "telefono", etiqueta: "Teléfono" },
        ]}
        columnas={[
          { etiqueta: "Nombre", valor: (p) => p.nombre },
          { etiqueta: "Contacto", valor: (p) => p.contacto || "" },
          { etiqueta: "Teléfono", valor: (p) => p.telefono || "" },
        ]}
        vacio={{ nombre: "", contacto: "", telefono: "" }}
        aFormulario={(p) => ({ nombre: p.nombre, contacto: p.contacto || "", telefono: p.telefono || "" })}
        aCuerpo={(f) => ({ nombre: f.nombre, contacto: f.contacto || null, telefono: f.telefono || null })}
      />

      <TarjetaCatalogo
        {...comun}
        titulo="Productos"
        ruta="/api/productos"
        items={datos.productos}
        campos={[
          { clave: "nombre", etiqueta: "Nombre", requerido: true },
          { clave: "categoria_id", etiqueta: "Categoría", requerido: true, opciones: opcionesCategorias },
          { clave: "unidad", etiqueta: "Unidad" },
          { clave: "stock_minimo", etiqueta: "Stock mínimo", tipo: "number", paso: "0.001" },
          { clave: "despacho_mensual", etiqueta: "Despacho mensual", tipo: "number", paso: "0.001" },
        ]}
        columnas={[
          { etiqueta: "Producto", valor: (p) => p.nombre },
          { etiqueta: "Categoría", valor: (p) => nombreDe(datos.categorias, p.categoria_id) },
          { etiqueta: "Unidad", valor: (p) => p.unidad },
          { etiqueta: "Mínimo", valor: (p) => p.stock_minimo, numero: true },
          { etiqueta: "Despacho mensual", valor: (p) => p.despacho_mensual, numero: true },
        ]}
        vacio={{ nombre: "", categoria_id: "", unidad: "unidad", stock_minimo: "0", despacho_mensual: "0" }}
        aFormulario={(p) => ({
          nombre: p.nombre,
          categoria_id: String(p.categoria_id),
          unidad: p.unidad,
          stock_minimo: String(p.stock_minimo),
          despacho_mensual: String(p.despacho_mensual),
        })}
        aCuerpo={(f) => ({
          nombre: f.nombre,
          categoria_id: Number(f.categoria_id),
          unidad: f.unidad || "unidad",
          stock_minimo: Number(f.stock_minimo) || 0,
          despacho_mensual: Number(f.despacho_mensual) || 0,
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
          { clave: "proveedor_id", etiqueta: "Proveedor", requerido: true, opciones: opcionesProveedores },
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
        titulo="Áreas"
        ruta="/api/areas"
        items={datos.areas}
        campos={[{ clave: "nombre", etiqueta: "Nombre", requerido: true }]}
        columnas={[{ etiqueta: "Nombre", valor: (a) => a.nombre }]}
        vacio={{ nombre: "" }}
        aFormulario={(a) => ({ nombre: a.nombre })}
        aCuerpo={(f) => ({ nombre: f.nombre })}
      />

      <TarjetaCatalogo
        {...comun}
        titulo="Cuadrillas"
        ruta="/api/cuadrillas"
        items={datos.cuadrillas}
        campos={[
          { clave: "nombre", etiqueta: "Nombre", requerido: true },
          { clave: "area_id", etiqueta: "Área", opciones: opcionesAreas, textoVacio: "Sin área" },
        ]}
        columnas={[
          { etiqueta: "Cuadrilla", valor: (c) => c.nombre },
          { etiqueta: "Área", valor: (c) => nombreDe(datos.areas, c.area_id) },
        ]}
        vacio={{ nombre: "", area_id: "" }}
        aFormulario={(c) => ({ nombre: c.nombre, area_id: c.area_id ? String(c.area_id) : "" })}
        aCuerpo={(f) => ({ nombre: f.nombre, area_id: f.area_id ? Number(f.area_id) : null })}
      />
    </>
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
    <div className="card">
      <h2>{titulo}</h2>
      <form onSubmit={enviar} style={{ marginBottom: 12 }}>
        <div className="grid-form">
          {campos.map((c) => (
            <label key={c.clave}>
              {c.etiqueta}
              {c.opciones ? (
                <select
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
                  type={c.tipo ?? "text"}
                  step={c.paso}
                  min={c.tipo === "number" ? "0" : undefined}
                  value={form[c.clave]}
                  onChange={(e) => setForm({ ...form, [c.clave]: e.target.value })}
                  required={c.requerido}
                />
              )}
            </label>
          ))}
          <div style={{ display: "flex", gap: 8 }}>
            <button className="primario" type="submit">
              {editandoId ? "Guardar cambios" : "Agregar"}
            </button>
            {editandoId && (
              <button type="button" onClick={cancelar}>Cancelar</button>
            )}
          </div>
        </div>
      </form>

      {items.length === 0 ? (
        <p className="vacio">No hay registros.</p>
      ) : (
        <table>
          <thead>
            <tr>
              {columnas.map((c) => (
                <th key={c.etiqueta} className={c.numero ? "numero" : ""}>{c.etiqueta}</th>
              ))}
              <th />
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id}>
                {columnas.map((c) => (
                  <td key={c.etiqueta} className={c.numero ? "numero" : ""}>{c.valor(item)}</td>
                ))}
                <td style={{ whiteSpace: "nowrap", textAlign: "right" }}>
                  {editable && <button onClick={() => editar(item)}>Editar</button>}{" "}
                  <button onClick={() => borrar(item)}>Eliminar</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
