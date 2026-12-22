// Lectura de facturas en PDF.
//
// Pasos: obtener las cajas de texto de cada página, agruparlas en filas, ubicar la tabla por sus
// encabezados y leer cada línea. El resultado es un *borrador*: el operador lo revisa en pantalla
// antes de guardarlo. Las líneas cuya aritmética no cuadra (cantidad × precio ≠ total) se marcan.
//
// De dónde salen las cajas:
//   1. La capa de texto del PDF (facturas generadas por computador): exacta, con posiciones.
//   2. OCR con Tesseract (español) sobre la página renderizada, solo si la página no tiene texto
//      (escaneos). Se renderiza a 200 DPI, igual que el lector anterior, para que los umbrales en
//      píxeles (220, 400) sigan teniendo el mismo sentido.
//
// Las librerías se cargan solo al usarse, para que la API arranque rápido y las pruebas no las necesiten.
import { ErrorApi } from "../util/errores.js";

const DPI = 200;
const ESCALA = DPI / 72;
const TOL = 0.002;
const NUM_RE = /^[-$]?\s?\d[\d.,]*$/;
const FECHA_RES = [/(\d{2})[/-](\d{2})[/-](\d{4})/, /(\d{4})-(\d{2})-(\d{2})/];
const FACTURA_RE = /\b(FVEL\s?\d+|FESG\s?\d+|FE[-\s]?\d+|CON\s?\d+|CPT\s?\d+)\b/;
const NIT_RE = /\b(\d{3}[.,]?\d{3}[.,]?\d{3}\s?[-–]\s?\d)\b/g;
const COLUMNAS_TABLA = {
  descripcion: /DESCRI|ARTICULO|ARTÍCULO|Articulo/i,
  cantidad: /^CANT/i,
  unitario: /UNITARIO|UNIT|PRECIO|VALOR UNID|VR\.? ?UNIT/i,
  bruto: /BRUTO/i,
};

// ---------------------------------------------------------------- Carga de librerías

let pdfjsPromesa = null;
let ocrPromesa = null;

function cargarPdfjs() {
  pdfjsPromesa ??= import("pdfjs-dist/legacy/build/pdf.mjs").catch((error) => {
    pdfjsPromesa = null;
    throw new ErrorApi(503, `El lector de PDF no está disponible: ${error.message}`);
  });
  return pdfjsPromesa;
}

function cargarOcr() {
  ocrPromesa ??= Promise.all([import("tesseract.js"), import("@napi-rs/canvas")])
    .then(async ([tesseract, canvas]) => {
      const trabajador = await tesseract.createWorker("spa");
      return { trabajador, crearLienzo: canvas.createCanvas };
    })
    .catch((error) => {
      ocrPromesa = null;
      throw new ErrorApi(503, `El OCR no está disponible: ${error.message}`);
    });
  return ocrPromesa;
}

// ---------------------------------------------------------------- Obtención de cajas

/** Producto de matrices 2D de PDF (igual que Util.transform de pdf.js). */
function multiplicar(m1, m2) {
  return [
    m1[0] * m2[0] + m1[1] * m2[2],
    m1[0] * m2[1] + m1[1] * m2[3],
    m1[2] * m2[0] + m1[3] * m2[2],
    m1[2] * m2[1] + m1[3] * m2[3],
    m1[4] * m2[0] + m1[5] * m2[2] + m2[4],
    m1[4] * m2[1] + m1[5] * m2[3] + m2[5],
  ];
}

async function cajasDeTexto(pagina) {
  const viewport = pagina.getViewport({ scale: ESCALA });
  const contenido = await pagina.getTextContent();
  return contenido.items
    .filter((item) => item.str && item.str.trim())
    .map((item) => {
      const m = multiplicar(viewport.transform, item.transform);
      const alto = Math.hypot(m[2], m[3]);
      return {
        t: item.str.trim(),
        s: 1,
        x0: m[4],
        x1: m[4] + item.width * ESCALA,
        y0: m[5] - alto,
        y1: m[5],
      };
    });
}

async function cajasPorOcr(pagina) {
  const { trabajador, crearLienzo } = await cargarOcr();
  const viewport = pagina.getViewport({ scale: ESCALA });
  const lienzo = crearLienzo(Math.ceil(viewport.width), Math.ceil(viewport.height));
  await pagina.render({ canvasContext: lienzo.getContext("2d"), viewport }).promise;
  const png = await lienzo.encode("png");
  const { data } = await trabajador.recognize(png, {}, { blocks: true });
  const palabras = [];
  for (const bloque of data.blocks ?? []) {
    for (const parrafo of bloque.paragraphs ?? []) {
      for (const linea of parrafo.lines ?? []) {
        for (const palabra of linea.words ?? []) {
          if (!palabra.text.trim()) continue;
          palabras.push({
            t: palabra.text.trim(),
            s: palabra.confidence / 100,
            x0: palabra.bbox.x0,
            x1: palabra.bbox.x1,
            y0: palabra.bbox.y0,
            y1: palabra.bbox.y1,
          });
        }
      }
    }
  }
  return palabras;
}

/** Cajas de texto de cada página: primero la capa de texto; si la página no la tiene, OCR. */
export async function leerPaginas(pdf) {
  const pdfjs = await cargarPdfjs();
  const documento = await pdfjs.getDocument({
    data: new Uint8Array(pdf),
    useSystemFonts: true,
    isEvalSupported: false,
  }).promise;
  const paginas = [];
  for (let numero = 1; numero <= documento.numPages; numero++) {
    const pagina = await documento.getPage(numero);
    let cajas = await cajasDeTexto(pagina);
    if (cajas.length < 3) cajas = await cajasPorOcr(pagina);
    paginas.push(cajas);
  }
  return paginas;
}

// ---------------------------------------------------------------- Lógica pura (sin lectura del PDF)

/** Convierte un número con separadores colombianos o anglosajones. null si no es número. */
export function num(texto) {
  let s = texto.replace(/\$/g, "").replace(/ /g, "");
  const negativo = s.startsWith("-");
  s = s.replace(/^-+/, "");
  if (!/^\d[\d.,]*$/.test(s)) return null;
  const ultimoPunto = s.lastIndexOf(".");
  const ultimaComa = s.lastIndexOf(",");
  let decimal = null;
  if (ultimoPunto !== -1 && ultimaComa !== -1) {
    decimal = ultimoPunto > ultimaComa ? "." : ",";
  } else if (ultimoPunto !== -1 || ultimaComa !== -1) {
    const separador = ultimoPunto !== -1 ? "." : ",";
    const partes = s.split(separador);
    // Varios separadores, o tres dígitos al final, indican miles: "1.660", "3,073,650".
    decimal = partes.length > 2 || partes[partes.length - 1].length === 3 ? null : separador;
  }
  let textoNum;
  if (decimal) {
    const indice = s.lastIndexOf(decimal);
    textoNum = s.slice(0, indice).replace(/[.,]/g, "") + "." + s.slice(indice + 1);
  } else {
    textoNum = s.replace(/[.,]/g, "");
  }
  const valor = Number(textoNum);
  if (Number.isNaN(valor)) return null;
  return negativo ? -valor : valor;
}

const mediana = (valores) => {
  const orden = [...valores].sort((a, b) => a - b);
  const medio = Math.floor(orden.length / 2);
  return orden.length % 2 ? orden[medio] : (orden[medio - 1] + orden[medio]) / 2;
};

/** Agrupa las cajas en filas según su centro vertical; cada fila va de izquierda a derecha. */
export function filas(cajas) {
  if (!cajas.length) return [];
  const tolerancia = 0.6 * mediana(cajas.map((c) => c.y1 - c.y0));
  const centro = (c) => (c.y0 + c.y1) / 2;
  const grupos = [];
  let actual = [];
  let referencia = null;
  for (const caja of [...cajas].sort((a, b) => centro(a) - centro(b))) {
    const cy = centro(caja);
    if (referencia === null || Math.abs(cy - referencia) <= tolerancia) {
      actual.push(caja);
      referencia = referencia === null ? cy : (referencia + cy) / 2;
    } else {
      grupos.push([...actual].sort((a, b) => a.x0 - b.x0));
      actual = [caja];
      referencia = cy;
    }
  }
  if (actual.length) grupos.push([...actual].sort((a, b) => a.x0 - b.x0));
  return grupos;
}

const textoDeFila = (fila) => fila.map((c) => c.t).join(" ");
const centroX = (caja) => (caja.x0 + caja.x1) / 2;

export function encabezado(texto) {
  const h = { numero_factura: null, fecha: null, nit_proveedor: null, proveedor_nombre: null };
  const factura = FACTURA_RE.exec(texto);
  if (factura) h.numero_factura = factura[1].replace(/\s/g, "");
  for (const rx of FECHA_RES) {
    const m = rx.exec(texto);
    if (m) {
      h.fecha = m[1].length === 2 ? `${m[3]}-${m[2]}-${m[1]}` : `${m[1]}-${m[2]}-${m[3]}`;
      break;
    }
  }
  for (const m of texto.matchAll(NIT_RE)) {
    const nit = m[1].replace(/\D/g, "");
    if (!nit.startsWith("800120175")) {
      // Acuasan es el comprador en todas las facturas: su NIT no cuenta.
      h.nit_proveedor = nit;
      break;
    }
  }
  return h;
}

/** Primera línea de mayúsculas en la parte superior, que no sea rótulo de factura. */
export function nombreProveedor(cajas) {
  const prohibidas = ["FACTURA", "VENTA", "NIT", "RESOLUC", "RÉGIMEN", "REGIMEN"];
  for (const caja of [...cajas].sort((a, b) => a.y0 - b.y0).slice(0, 40)) {
    const texto = caja.t.trim();
    const letras = [...texto].filter((ch) => /\p{L}/u.test(ch));
    if (letras.length >= 6 && letras.filter((ch) => /\p{Lu}/u.test(ch)).length / letras.length > 0.8) {
      if (!prohibidas.some((p) => texto.toUpperCase().includes(p))) return texto;
    }
  }
  return null;
}

/** Localiza la fila de encabezados de la tabla y el centro horizontal de cada columna. */
function columnas(fs) {
  for (let i = 0; i < fs.length; i++) {
    const t = textoDeFila(fs[i]).toUpperCase();
    if (t.includes("CANT") && ["DESCRI", "UNIT", "VALOR", "PRECIO", "ARTICULO", "ARTÍCULO"].some((p) => t.includes(p))) {
      const cols = {};
      for (const caja of fs[i]) {
        const txt = caja.t.trim();
        for (const [nombre, rx] of Object.entries(COLUMNAS_TABLA)) {
          if (rx.test(txt) && !(nombre in cols)) cols[nombre] = centroX(caja);
        }
        if (/TOTAL/i.test(txt) && !txt.toUpperCase().includes("SUB")) {
          cols.total = Math.max(cols.total ?? 0, centroX(caja));
        }
      }
      // Algunos encabezados quedan partidos en las dos filas siguientes.
      for (const siguiente of fs.slice(i + 1, i + 3)) {
        for (const caja of siguiente) {
          const txt = caja.t.trim();
          if (COLUMNAS_TABLA.unitario.test(txt) && !("unitario" in cols)) cols.unitario = centroX(caja);
          if (COLUMNAS_TABLA.bruto.test(txt) && !("bruto" in cols)) cols.bruto = centroX(caja);
          if (/^(total|valor|vr\.? ?total)$/i.test(txt)) cols.total = Math.max(cols.total ?? 0, centroX(caja));
        }
      }
      return [i, cols];
    }
  }
  return [null, {}];
}

function finDeTabla(fs, inicio) {
  for (let j = inicio; j < fs.length; j++) {
    if (/SUB\s?-?\s?TOTAL|TOTAL BRUTO|SON:|VALOR EN LETRAS|TOTAL ITEMS|CANTIDAD DE L/.test(textoDeFila(fs[j]).toUpperCase())) {
      return j;
    }
  }
  return fs.length;
}

/** Asigna cada número a la columna con centro horizontal más cercano (máximo 220 px). */
function asignar(numeros, cols) {
  const salida = {};
  for (const [caja, valor] of numeros) {
    const cx = centroX(caja);
    const candidatos = Object.keys(cols).filter((k) => k !== "descripcion");
    if (!candidatos.length) continue;
    const nombre = candidatos.reduce((mejor, k) => (Math.abs(cols[k] - cx) < Math.abs(cols[mejor] - cx) ? k : mejor));
    if (Math.abs(cols[nombre] - cx) < 220 && !(nombre in salida)) salida[nombre] = valor;
  }
  return salida;
}

function cuadra(a, b) {
  if (a == null || b == null) return false;
  return Math.abs(a - b) <= Math.max(1, Math.abs(b) * TOL);
}

export function lineas(fs) {
  const [inicio, cols] = columnas(fs);
  if (inicio === null) return [[], cols];
  const fin = finDeTabla(fs, inicio + 1);
  const items = [];
  for (const fila of fs.slice(inicio + 1, fin)) {
    const numeros = [];
    const textos = [];
    for (const caja of fila) {
      const valor = NUM_RE.test(caja.t.trim()) ? num(caja.t.trim()) : null;
      if (valor !== null) numeros.push([caja, valor]);
      else textos.push(caja);
    }
    if (numeros.length) {
      const a = asignar(numeros, cols);
      let cantidadLeida = a.cantidad ?? null;
      let unitario = a.unitario ?? null;
      const bruto = a.bruto ?? null;
      let total = a.total ?? null;
      if (total === null && bruto === null && numeros.length >= 3) {
        // Sin encabezados reconocibles: último = total, penúltimo = unitario, antepenúltimo = cantidad.
        total = numeros[numeros.length - 1][1];
        unitario = numeros[numeros.length - 2][1];
        cantidadLeida = numeros[numeros.length - 3][1];
      }
      const base = bruto !== null ? bruto : total;
      const coincide =
        cantidadLeida !== null && unitario !== null && base !== null ? cuadra(cantidadLeida * unitario, base) : false;
      const descripcion = textos
        .filter((c) => !("descripcion" in cols) || Math.abs(centroX(c) - cols.descripcion) < 400)
        .map((c) => c.t.trim())
        .join(" ");
      items.push({
        descripcion,
        cantidad: cantidadLeida,
        costo_unitario: unitario,
        total,
        base,
        cuadra: coincide,
      });
    } else if (items.length && textos.length) {
      // Línea sin números: continuación de la descripción del producto anterior.
      const extra = textos.map((c) => c.t.trim()).join(" ");
      const anterior = items[items.length - 1];
      anterior.descripcion = (anterior.descripcion + " " + extra).trim();
    }
  }
  return [items, cols];
}

export function subtotalLeido(texto) {
  const m = /(?:SUB\s?-?\s?TOTAL|Subtotal|Sub total)\s*:?\s*\$?\s*([\d.,]+)/i.exec(texto);
  return m ? num(m[1]) : null;
}

const formatoMoneda = (valor) =>
  valor.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Convierte las cajas de las páginas en un borrador de factura. */
export function interpretar(paginas) {
  const cajas = paginas.flat();
  const texto = cajas.map((c) => c.t).join(" ");
  const datos = encabezado(texto);
  datos.proveedor_nombre = paginas.length ? nombreProveedor(paginas[0]) : null;

  const items = [];
  for (const pagina of paginas) items.push(...lineas(filas(pagina))[0]);

  const subtotal = subtotalLeido(texto);
  const suma = items.reduce((acc, i) => acc + (i.total ?? 0), 0);
  const advertencias = [];
  if (!items.length) advertencias.push("No se encontró la tabla de productos; revise el PDF.");
  if (items.some((i) => !i.cuadra)) {
    advertencias.push("Hay líneas cuya cantidad × precio no coincide con el total.");
  }
  if (subtotal !== null && Math.abs(suma - subtotal) > 1) {
    advertencias.push(
      `La suma de las líneas (${formatoMoneda(suma)}) no coincide con el subtotal (${formatoMoneda(subtotal)}).`,
    );
  }
  return {
    encabezado: datos,
    lineas: items,
    subtotal_leido: subtotal,
    suma_lineas: suma,
    advertencias,
  };
}

/**
 * Un borrador por página: cada página del PDF es una factura distinta.
 * Cada borrador incluye el PDF de su página, para guardarlo como soporte de esa factura.
 */
export async function extraerPaginas(pdf) {
  const { PDFDocument } = await import("pdf-lib");
  const paginas = await leerPaginas(pdf);
  const original = await PDFDocument.load(pdf, { ignoreEncryption: true });
  const salida = [];
  for (let indice = 0; indice < paginas.length; indice++) {
    const borrador = interpretar([paginas[indice]]);
    const individual = await PDFDocument.create();
    const [copia] = await individual.copyPages(original, [indice]);
    individual.addPage(copia);
    salida.push({ pagina: indice + 1, pdf: Buffer.from(await individual.save()), ...borrador });
  }
  return salida;
}
