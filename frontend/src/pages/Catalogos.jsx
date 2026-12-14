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

  // Devuelve true si se guardó, para que cada formulario limpie sus campos.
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

  return (
    <>
      {error && <p className="mensaje-error">{error}</p>}
      {ok && <p className="mensaje-ok">{ok}</p>}

      <CategoriasCard categorias={datos.categorias} guardar={guardar} />
      <ProveedoresCard proveedores={datos.proveedores} guardar={guardar} />
      <ProductosCard productos={datos.productos} categorias={datos.categorias} guardar={guardar} />
      <PreciosCard
        precios={datos.precios}
        productos={datos.productos}
        proveedores={datos.proveedores}
        guardar={guardar}
      />
      <AreasCard areas={datos.areas} guardar={guardar} />
      <CuadrillasCard cuadrillas={datos.cuadrillas} areas={datos.areas} guardar={guardar} />
    </>
  );
}

function CategoriasCard({ categorias, guardar }) {
  const [nombre, setNombre] = useState("");

  async function enviar(e) {
    e.preventDefault();
    if (await guardar("POST", "/api/categorias", { nombre }, "Categoría creada")) setNombre("");
  }

  return (
    <div className="card">
      <h2>Categorías</h2>
      <form className="grid-form" onSubmit={enviar} style={{ marginBottom: 12 }}>
        <label>
          Nombre
          <input value={nombre} onChange={(e) => setNombre(e.target.value)} required />
        </label>
        <div>
          <button className="primario" type="submit">Agregar</button>
        </div>
      </form>
      <p className="vacio" style={{ margin: 0 }}>
        {categorias.length === 0 ? "No hay categorías." : categorias.map((c) => c.nombre).join(", ")}
      </p>
    </div>
  );
}

function ProveedoresCard({ proveedores, guardar }) {
  const VACIO = { nombre: "", contacto: "", telefono: "" };
  const [form, setForm] = useState(VACIO);

  async function enviar(e) {
    e.preventDefault();
    const cuerpo = {
      nombre: form.nombre,
      contacto: form.contacto || null,
      telefono: form.telefono || null,
    };
    if (await guardar("POST", "/api/proveedores", cuerpo, "Proveedor creado")) setForm(VACIO);
  }

  return (
    <div className="card">
      <h2>Proveedores</h2>
      <form className="grid-form" onSubmit={enviar} style={{ marginBottom: 12 }}>
        <label>
          Nombre
          <input value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} required />
        </label>
        <label>
          Contacto
          <input value={form.contacto} onChange={(e) => setForm({ ...form, contacto: e.target.value })} />
        </label>
        <label>
          Teléfono
          <input value={form.telefono} onChange={(e) => setForm({ ...form, telefono: e.target.value })} />
        </label>
        <div>
          <button className="primario" type="submit">Agregar</button>
        </div>
      </form>
      {proveedores.length === 0 ? (
        <p className="vacio">No hay proveedores.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Nombre</th>
              <th>Contacto</th>
              <th>Teléfono</th>
            </tr>
          </thead>
          <tbody>
            {proveedores.map((p) => (
              <tr key={p.id}>
                <td>{p.nombre}</td>
                <td>{p.contacto || ""}</td>
                <td>{p.telefono || ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function ProductosCard({ productos, categorias, guardar }) {
  const VACIO = { nombre: "", categoria_id: "", unidad: "unidad", stock_minimo: "0", despacho_mensual: "0" };
  const [form, setForm] = useState(VACIO);

  async function enviar(e) {
    e.preventDefault();
    const cuerpo = {
      nombre: form.nombre,
      categoria_id: Number(form.categoria_id),
      unidad: form.unidad || "unidad",
      stock_minimo: Number(form.stock_minimo) || 0,
      despacho_mensual: Number(form.despacho_mensual) || 0,
    };
    if (await guardar("POST", "/api/productos", cuerpo, "Producto creado")) setForm(VACIO);
  }

  return (
    <div className="card">
      <h2>Productos</h2>
      <form onSubmit={enviar} style={{ marginBottom: 12 }}>
        <div className="grid-form">
          <label>
            Nombre
            <input value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} required />
          </label>
          <label>
            Categoría
            <select value={form.categoria_id} onChange={(e) => setForm({ ...form, categoria_id: e.target.value })} required>
              <option value="">Seleccionar…</option>
              {categorias.map((c) => (
                <option key={c.id} value={c.id}>{c.nombre}</option>
              ))}
            </select>
          </label>
          <label>
            Unidad
            <input value={form.unidad} onChange={(e) => setForm({ ...form, unidad: e.target.value })} />
          </label>
          <label>
            Stock mínimo
            <input type="number" step="0.001" min="0" value={form.stock_minimo} onChange={(e) => setForm({ ...form, stock_minimo: e.target.value })} />
          </label>
          <label>
            Despacho mensual
            <input type="number" step="0.001" min="0" value={form.despacho_mensual} onChange={(e) => setForm({ ...form, despacho_mensual: e.target.value })} />
          </label>
          <div>
            <button className="primario" type="submit">Agregar</button>
          </div>
        </div>
      </form>
      {productos.length === 0 ? (
        <p className="vacio">No hay productos.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Producto</th>
              <th>Categoría</th>
              <th>Unidad</th>
              <th className="numero">Mínimo</th>
              <th className="numero">Despacho mensual</th>
            </tr>
          </thead>
          <tbody>
            {productos.map((p) => (
              <tr key={p.id}>
                <td>{p.nombre}</td>
                <td>{nombreDe(categorias, p.categoria_id)}</td>
                <td>{p.unidad}</td>
                <td className="numero">{p.stock_minimo}</td>
                <td className="numero">{p.despacho_mensual}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function PreciosCard({ precios, productos, proveedores, guardar }) {
  const VACIO = { producto_id: "", proveedor_id: "", costo_unitario: "" };
  const [form, setForm] = useState(VACIO);

  async function enviar(e) {
    e.preventDefault();
    const cuerpo = {
      producto_id: Number(form.producto_id),
      proveedor_id: Number(form.proveedor_id),
      costo_unitario: Number(form.costo_unitario),
    };
    if (await guardar("PUT", "/api/precios", cuerpo, "Precio guardado")) setForm(VACIO);
  }

  return (
    <div className="card">
      <h2>Precios por proveedor</h2>
      <p className="vacio" style={{ marginTop: 0 }}>
        Si ya existe un precio para ese producto y proveedor, se actualiza.
      </p>
      <form onSubmit={enviar} style={{ marginBottom: 12 }}>
        <div className="grid-form">
          <label>
            Producto
            <select value={form.producto_id} onChange={(e) => setForm({ ...form, producto_id: e.target.value })} required>
              <option value="">Seleccionar…</option>
              {productos.map((p) => (
                <option key={p.id} value={p.id}>{p.nombre}</option>
              ))}
            </select>
          </label>
          <label>
            Proveedor
            <select value={form.proveedor_id} onChange={(e) => setForm({ ...form, proveedor_id: e.target.value })} required>
              <option value="">Seleccionar…</option>
              {proveedores.map((p) => (
                <option key={p.id} value={p.id}>{p.nombre}</option>
              ))}
            </select>
          </label>
          <label>
            Costo unitario
            <input type="number" step="0.01" min="0" value={form.costo_unitario} onChange={(e) => setForm({ ...form, costo_unitario: e.target.value })} required />
          </label>
          <div>
            <button className="primario" type="submit">Guardar precio</button>
          </div>
        </div>
      </form>
      {precios.length === 0 ? (
        <p className="vacio">No hay precios registrados.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Producto</th>
              <th>Proveedor</th>
              <th className="numero">Costo unitario</th>
            </tr>
          </thead>
          <tbody>
            {precios.map((p) => (
              <tr key={p.id}>
                <td>{nombreDe(productos, p.producto_id)}</td>
                <td>{nombreDe(proveedores, p.proveedor_id)}</td>
                <td className="numero">{formatearMoneda(p.costo_unitario)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function AreasCard({ areas, guardar }) {
  const [nombre, setNombre] = useState("");

  async function enviar(e) {
    e.preventDefault();
    if (await guardar("POST", "/api/areas", { nombre }, "Área creada")) setNombre("");
  }

  return (
    <div className="card">
      <h2>Áreas</h2>
      <form className="grid-form" onSubmit={enviar} style={{ marginBottom: 12 }}>
        <label>
          Nombre
          <input value={nombre} onChange={(e) => setNombre(e.target.value)} required />
        </label>
        <div>
          <button className="primario" type="submit">Agregar</button>
        </div>
      </form>
      <p className="vacio" style={{ margin: 0 }}>
        {areas.length === 0 ? "No hay áreas." : areas.map((a) => a.nombre).join(", ")}
      </p>
    </div>
  );
}

function CuadrillasCard({ cuadrillas, areas, guardar }) {
  const VACIO = { nombre: "", area_id: "" };
  const [form, setForm] = useState(VACIO);

  async function enviar(e) {
    e.preventDefault();
    const cuerpo = { nombre: form.nombre, area_id: form.area_id ? Number(form.area_id) : null };
    if (await guardar("POST", "/api/cuadrillas", cuerpo, "Cuadrilla creada")) setForm(VACIO);
  }

  return (
    <div className="card">
      <h2>Cuadrillas</h2>
      <form onSubmit={enviar} style={{ marginBottom: 12 }}>
        <div className="grid-form">
          <label>
            Nombre
            <input value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} required />
          </label>
          <label>
            Área
            <select value={form.area_id} onChange={(e) => setForm({ ...form, area_id: e.target.value })}>
              <option value="">Sin área</option>
              {areas.map((a) => (
                <option key={a.id} value={a.id}>{a.nombre}</option>
              ))}
            </select>
          </label>
          <div>
            <button className="primario" type="submit">Agregar</button>
          </div>
        </div>
      </form>
      {cuadrillas.length === 0 ? (
        <p className="vacio">No hay cuadrillas.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Cuadrilla</th>
              <th>Área</th>
            </tr>
          </thead>
          <tbody>
            {cuadrillas.map((c) => (
              <tr key={c.id}>
                <td>{c.nombre}</td>
                <td>{nombreDe(areas, c.area_id)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
