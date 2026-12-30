// Almacén del módulo de entradas. Los datos viven en localStorage y todo cambio pasa por
// registrarFactura o reiniciarDatos, así el stock se calcula en un solo lugar.
import { useEffect, useState } from "react";

const CLAVE = "acuasan.entradas.v1";
const EVENTO_CAMBIO = "acuasan:almacen-cambio";

export const TASA_IVA = 0.19;
export const UMBRAL_STOCK_BAJO = 10;

const PRODUCTOS_PRUEBA = [
  { codigo: "ACU-001", nombre: 'Tubería PVC 1/2" x 6 m', unidad: "Und", stock: 40, costoUnitario: 12500 },
  { codigo: "ACU-002", nombre: 'Codo PVC 1/2" 90°', unidad: "Und", stock: 120, costoUnitario: 850 },
  { codigo: "ACU-003", nombre: "Pegante PVC 1/4 galón", unidad: "Und", stock: 18, costoUnitario: 22000 },
  { codigo: "ACU-004", nombre: "Cinta teflón", unidad: "Rollo", stock: 60, costoUnitario: 1200 },
  { codigo: "ACU-005", nombre: 'Llave de paso 1/2"', unidad: "Und", stock: 8, costoUnitario: 15800 },
  { codigo: "ACU-006", nombre: "Cemento blanco 25 kg", unidad: "Bulto", stock: 5, costoUnitario: 28000 },
];

// Datos de prueba: 6 productos y ninguna factura.
function datosIniciales() {
  return {
    productos: PRODUCTOS_PRUEBA.map((p) => ({ ...p, stockAnterior: p.stock, ultimaEntrada: 0 })),
    facturas: [],
  };
}

export function leerDatos() {
  try {
    const crudo = localStorage.getItem(CLAVE);
    if (!crudo) return datosIniciales();
    const datos = JSON.parse(crudo);
    if (!Array.isArray(datos.productos) || !Array.isArray(datos.facturas)) throw new Error("formato");
    return datos;
  } catch {
    // Si el dato guardado está dañado se usan los datos de prueba; la próxima escritura lo reemplaza.
    return datosIniciales();
  }
}

function guardarDatos(datos) {
  localStorage.setItem(CLAVE, JSON.stringify(datos));
  window.dispatchEvent(new Event(EVENTO_CAMBIO));
}

export function reiniciarDatos() {
  guardarDatos(datosIniciales());
}

// Devuelve los datos y se actualiza cada vez que cambian (también si cambian en otra pestaña).
export function useAlmacen() {
  const [datos, setDatos] = useState(leerDatos);
  useEffect(() => {
    const actualizar = () => setDatos(leerDatos());
    window.addEventListener(EVENTO_CAMBIO, actualizar);
    window.addEventListener("storage", actualizar);
    return () => {
      window.removeEventListener(EVENTO_CAMBIO, actualizar);
      window.removeEventListener("storage", actualizar);
    };
  }, []);
  return datos;
}

// ---------- Utilidades ----------

const normalizar = (texto) => String(texto ?? "").trim().toLowerCase();

export function nuevoId() {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

// Fecha local en formato AAAA-MM-DD (toISOString usa UTC y puede cambiar el día).
export function hoyISO() {
  const ahora = new Date();
  return new Date(ahora.getTime() - ahora.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export function iguales(a, b) {
  return normalizar(a) !== "" && normalizar(a) === normalizar(b);
}

export function redondear2(valor) {
  return Math.round((Number(valor) || 0) * 100) / 100;
}

export function subtotalLinea(fila) {
  return redondear2(Number(fila.cantidad) * Number(fila.costo));
}

export function calcularTotales(filas, aplicaIva) {
  const subtotal = redondear2(filas.reduce((suma, fila) => suma + subtotalLinea(fila), 0));
  const iva = aplicaIva ? redondear2(subtotal * TASA_IVA) : 0;
  return { subtotal, iva, total: redondear2(subtotal + iva) };
}

// Un producto coincide por código; si no hay código, por nombre.
export function buscarProducto(productos, fila) {
  const porCodigo = fila.codigo.trim() ? productos.find((p) => iguales(p.codigo, fila.codigo)) : undefined;
  if (porCodigo) return porCodigo;
  return fila.nombre.trim() ? productos.find((p) => iguales(p.nombre, fila.nombre)) : undefined;
}

// Sugerencias del autocompletado: productos cuyo código o nombre contiene el texto escrito.
export function buscarSugerencias(productos, campo, consulta, limite = 8) {
  const texto = normalizar(consulta);
  if (!texto) return [];
  return productos
    .filter((p) => normalizar(campo === "codigo" ? p.codigo : p.nombre).includes(texto))
    .slice(0, limite);
}

function siguienteCodigo(productos) {
  const usados = new Set(productos.map((p) => normalizar(p.codigo)));
  let n = productos.length + 1;
  let codigo = `PRD-${String(n).padStart(3, "0")}`;
  while (usados.has(normalizar(codigo))) {
    n += 1;
    codigo = `PRD-${String(n).padStart(3, "0")}`;
  }
  return codigo;
}

// ---------- Factura ----------

// Devuelve la lista de errores (vacía si la factura se puede guardar).
// Cada error puede llevar `campo` (cabecera) o `filaId` (fila de la planilla) para marcarlo en pantalla.
export function validarFactura(cabecera, filas) {
  const errores = [];
  const numero = cabecera.numero.trim();
  const datos = leerDatos();

  if (!numero) {
    errores.push({ campo: "numero", mensaje: "Falta el número de factura." });
  } else if (datos.facturas.some((f) => iguales(f.numero, numero))) {
    errores.push({ campo: "numero", mensaje: `Ya existe una factura con el número ${numero}.` });
  }
  if (!cabecera.proveedor.trim()) errores.push({ campo: "proveedor", mensaje: "Falta el proveedor." });
  if (!cabecera.fecha) errores.push({ campo: "fecha", mensaje: "Falta la fecha de emisión." });
  if (filas.length === 0) errores.push({ mensaje: "La factura no tiene productos." });

  filas.forEach((fila, indice) => {
    const error = (mensaje) => errores.push({ filaId: fila.id, mensaje: `Fila ${indice + 1}: ${mensaje}` });
    const sinDatos = [fila.codigo, fila.nombre, fila.cantidad, fila.costo].every((v) => !String(v).trim());

    if (sinDatos) return error("la fila está vacía. Complétela o elimínela.");
    if (!fila.codigo.trim() && !fila.nombre.trim()) return error("falta el código o el nombre del producto.");
    if (!buscarProducto(datos.productos, fila) && !fila.nombre.trim()) {
      return error("el código no existe en el inventario; escriba el nombre para crearlo.");
    }
    if (!(Number(fila.cantidad) > 0)) error("la cantidad debe ser mayor que cero.");
    if (!(Number(fila.costo) > 0)) error("el costo unitario debe ser mayor que cero.");
  });

  return errores;
}

// Valida y aplica la factura al inventario en una sola escritura.
// Suma la cantidad al stock de productos existentes, crea los nuevos con stock anterior 0.
export function registrarFactura(cabecera, filas) {
  const errores = validarFactura(cabecera, filas);
  if (errores.length > 0) throw new Error(errores[0].mensaje);

  const datos = leerDatos();
  const productos = datos.productos.map((p) => ({ ...p }));
  const entradas = new Map(); // código -> cantidad que entra con esta factura
  const creados = new Set();
  const items = [];

  for (const fila of filas) {
    const cantidad = Number(fila.cantidad);
    const costo = Number(fila.costo);
    let producto = buscarProducto(productos, fila);

    if (!producto) {
      producto = {
        codigo: fila.codigo.trim() || siguienteCodigo(productos),
        nombre: fila.nombre.trim(),
        unidad: fila.unidad.trim() || "Und",
        stock: 0,
        stockAnterior: 0,
        ultimaEntrada: 0,
        costoUnitario: costo,
      };
      productos.push(producto);
      creados.add(producto.codigo);
    }

    producto.stock = redondear2(producto.stock + cantidad);
    producto.costoUnitario = costo; // el último costo de compra queda como costo del producto
    entradas.set(producto.codigo, redondear2((entradas.get(producto.codigo) ?? 0) + cantidad));
    items.push({
      codigo: producto.codigo,
      nombre: producto.nombre,
      unidad: producto.unidad,
      cantidad,
      costoUnitario: costo,
      subtotal: redondear2(cantidad * costo),
    });
  }

  // Para cada producto tocado: la última entrada es lo que entró con esta factura
  // y el stock anterior es lo que quedaba antes de ella.
  for (const producto of productos) {
    const entrada = entradas.get(producto.codigo);
    if (entrada === undefined) continue;
    producto.ultimaEntrada = entrada;
    producto.stockAnterior = redondear2(producto.stock - entrada);
  }

  const aplicaIva = Boolean(cabecera.aplicaIva);
  const factura = {
    id: nuevoId(),
    numero: cabecera.numero.trim(),
    fecha: cabecera.fecha,
    proveedor: cabecera.proveedor.trim(),
    observaciones: cabecera.observaciones.trim(),
    aplicaIva,
    ...calcularTotales(filas, aplicaIva),
    items,
    creadaEn: new Date().toISOString(),
  };

  guardarDatos({ productos, facturas: [factura, ...datos.facturas] });

  return {
    factura,
    codigos: [...entradas.keys()],
    nuevos: creados.size,
    actualizados: entradas.size - creados.size,
  };
}

// ---------- Formato ----------

const formatoDinero = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 2 });
const formatoNumero = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 2 });

export function formatearDinero(valor) {
  return formatoDinero.format(Number(valor) || 0);
}

export function formatearNumero(valor) {
  return formatoNumero.format(Number(valor) || 0);
}
