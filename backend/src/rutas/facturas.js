import { Router } from "express";
import multer from "multer";
import { filas, pool, una } from "../db/pool.js";
import { FacturaIn, primerError, validar } from "../esquemas.js";
import { registrarFactura } from "../servicios/operaciones.js";
import { limitesPeriodo } from "../servicios/periodos.js";
import { ErrorApi, fallo } from "../util/errores.js";
import { idRuta } from "../util/parametros.js";
import { razonSimilitud } from "../util/similitud.js";

const TAMANO_MAXIMO = 20 * 1024 * 1024; // 20 MB
const UMBRAL_PRODUCTO = 0.6;

const subida = multer({ storage: multer.memoryStorage(), limits: { fileSize: TAMANO_MAXIMO } }).single("archivo");

/** Texto normalizado para comparar nombres: sin tildes, en mayúsculas y solo letras y números. */
function normalizar(texto) {
  if (!texto) return "";
  return texto
    .normalize("NFKD")
    .replace(/[^\x00-\x7F]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
}

/** Acepta el archivo solo si es PDF y no está vacío. */
function leerPdf(archivo) {
  if (!archivo) {
    throw fallo(422, [{ loc: ["body", "archivo"], msg: "Field required", type: "missing" }]);
  }
  const esPdf =
    (archivo.mimetype || "").toLowerCase() === "application/pdf" ||
    (archivo.originalname || "").toLowerCase().endsWith(".pdf");
  if (!esPdf) throw fallo(400, "El archivo debe ser un PDF");
  if (!archivo.buffer || archivo.buffer.length === 0) throw fallo(400, "El archivo está vacío");
  return archivo.buffer;
}

async function proveedorSugerido(nit, nombre) {
  const proveedores = await filas(pool, "SELECT id, nombre, nit FROM proveedores ORDER BY id");
  if (nit) {
    const coincide = proveedores.find((p) => p.nit && p.nit.replace(/\D/g, "") === nit);
    if (coincide) return coincide;
  }
  if (nombre) {
    const norma = normalizar(nombre);
    let mejor = null;
    let puntaje = 0;
    for (const p of proveedores) {
      const r = razonSimilitud(norma, normalizar(p.nombre));
      if (r > puntaje) {
        mejor = p;
        puntaje = r;
      }
    }
    if (mejor && puntaje >= 0.8) return mejor;
  }
  return null;
}

function productoSugerido(descripcion, productos) {
  const norma = normalizar(descripcion);
  if (!norma) return null;
  let mejor = null;
  let puntaje = 0;
  for (const p of productos) {
    const r = razonSimilitud(norma, normalizar(p.nombre));
    if (r > puntaje) {
      mejor = p;
      puntaje = r;
    }
  }
  return puntaje >= UMBRAL_PRODUCTO ? mejor : null;
}

/** `extraerPaginas` se toma del argumento (pruebas) o del lector real, que se carga solo al usarse. */
export default function rutasFacturas({ extraerPaginas } = {}) {
  const r = Router();

  const extractor = async () => {
    if (extraerPaginas) return extraerPaginas;
    return (await import("../servicios/extraccion.js")).extraerPaginas;
  };

  r.get("/facturas", async (req, res) => {
    const valores = [];
    let where = "";
    if (req.query.mes !== undefined) {
      const { inicio, fin } = limitesPeriodo(String(req.query.mes));
      valores.push(inicio, fin);
      where = "WHERE f.fecha >= $1 AND f.fecha < $2";
    }
    const lineas = await filas(
      pool,
      `SELECT f.id, f.numero_factura, f.fecha, f.proveedor_id, pr.nombre AS proveedor, f.dependencia_id,
              f.producto_id, p.nombre AS producto, f.cantidad, f.costo_unitario, f.negativos_cruzados, f.pedido_id
         FROM facturas_entrada f
         JOIN proveedores pr ON pr.id = f.proveedor_id
         JOIN productos p ON p.id = f.producto_id
         ${where}
        ORDER BY f.fecha DESC, f.id DESC LIMIT 500`,
      valores,
    );
    const soportes = new Map(
      (await filas(pool, "SELECT id, proveedor_id, numero_factura FROM facturas_soporte")).map((s) => [
        `${s.proveedor_id}|${s.numero_factura}`,
        s.id,
      ]),
    );
    res.json(
      lineas.map((l) => ({
        ...l,
        soporte_id: soportes.get(`${l.proveedor_id}|${l.numero_factura}`) ?? null,
      })),
    );
  });

  /** Registra una factura. Liquida primero los negativos pendientes de cada producto. */
  r.post("/facturas", async (req, res) => {
    const datos = validar(FacturaIn, req.body);
    res.status(201).json(await registrarFactura(datos));
  });

  /** Lee el PDF y devuelve un borrador por página (cada página es una factura). No guarda nada. */
  r.post("/facturas/escanear", subida, async (req, res) => {
    const rawDep = req.body?.dependencia_id;
    let dependenciaId = null;
    if (rawDep !== undefined && rawDep !== null && String(rawDep).trim() !== "") {
      dependenciaId = Number(rawDep);
      if (!Number.isInteger(dependenciaId)) {
        throw fallo(422, [{ loc: ["body", "dependencia_id"], msg: "Debe ser un número entero", type: "int_parsing" }]);
      }
      if (!(await una(pool, "SELECT id FROM dependencias WHERE id = $1", [dependenciaId]))) {
        throw fallo(400, "La dependencia no existe");
      }
    }
    const pdf = leerPdf(req.file);

    let paginas;
    try {
      paginas = await (await extractor())(pdf);
    } catch (error) {
      if (error instanceof ErrorApi) throw error;
      throw fallo(422, `No se pudo leer el PDF: ${error.message}`);
    }

    const productos =
      dependenciaId !== null
        ? await filas(pool, "SELECT id, nombre, dependencia_id FROM productos WHERE dependencia_id = $1 ORDER BY id", [
            dependenciaId,
          ])
        : await filas(pool, "SELECT id, nombre, dependencia_id FROM productos ORDER BY id");
    const facturas = [];
    for (const pagina of paginas) {
      const enc = pagina.encabezado;
      const proveedor = await proveedorSugerido(enc.nit_proveedor, enc.proveedor_nombre);
      const lineas = pagina.lineas.map((linea) => {
        const sugerido = productoSugerido(linea.descripcion, productos);
        return {
          descripcion: linea.descripcion,
          cantidad: linea.cantidad,
          costo_unitario: linea.costo_unitario,
          total: linea.total,
          base: linea.base ?? null,
          cuadra: linea.cuadra,
          dependencia_id: dependenciaId ?? (sugerido ? sugerido.dependencia_id : null),
          producto_id: sugerido ? sugerido.id : null,
          producto_nombre: sugerido ? sugerido.nombre : null,
        };
      });
      const advertencias = [...pagina.advertencias];
      if (!proveedor) advertencias.push("No se reconoció el proveedor; elíjalo antes de guardar.");
      if (lineas.some((l) => l.producto_id === null)) {
        advertencias.push(
          dependenciaId !== null
            ? "Hay productos sin asociar en esta dependencia; asócielos antes de guardar."
            : "Asigne el área y el producto correspondiente a cada material antes de guardar.",
        );
      }
      facturas.push({
        pagina: pagina.pagina,
        encabezado: {
          numero_factura: enc.numero_factura,
          fecha: enc.fecha,
          proveedor_id: proveedor ? proveedor.id : null,
          proveedor_nombre_leido: enc.proveedor_nombre,
          nit_leido: enc.nit_proveedor,
        },
        lineas,
        subtotal_leido: pagina.subtotal_leido,
        suma_lineas: pagina.suma_lineas,
        advertencias,
        pdf_base64: pagina.pdf.toString("base64"),
      });
    }
    res.json({ dependencia_id: dependenciaId, archivo: req.file.originalname, facturas });
  });

  /** Registra la factura revisada y guarda su PDF original en la misma transacción. */
  r.post("/facturas/con-soporte", subida, async (req, res) => {
    let datosJson;
    try {
      datosJson = JSON.parse(req.body?.datos ?? "null");
    } catch {
      throw fallo(422, "El campo datos no es JSON válido");
    }
    const factura = primerError(FacturaIn, datosJson);
    const pdf = leerPdf(req.file);
    const resultado = await registrarFactura(factura, {
      nombre_archivo: (req.file.originalname || "factura.pdf").slice(0, 255),
      tipo_contenido: "application/pdf",
      contenido: pdf,
    });
    res.status(201).json(resultado);
  });

  r.get("/facturas/soportes/:id", async (req, res) => {
    const id = idRuta(req.params.id, "soporte_id");
    const soporte = await una(
      pool,
      "SELECT nombre_archivo, tipo_contenido, contenido FROM facturas_soporte WHERE id = $1",
      [id],
    );
    if (!soporte) throw fallo(404, "La factura no tiene PDF guardado");
    res.type(soporte.tipo_contenido);
    res.set("Content-Disposition", `inline; filename="${soporte.nombre_archivo}"`);
    res.send(soporte.contenido);
  });

  return r;
}
