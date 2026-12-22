// Validación de los cuerpos de petición (equivalente a schemas.py con pydantic).
import { z } from "zod";
import { fallo } from "./util/errores.js";

// Los números pueden llegar como número o como texto ("50"), como hacía pydantic con Decimal.
const convertir = (valor) => (typeof valor === "string" && valor.trim() !== "" ? Number(valor) : valor);
const numero = z.preprocess(convertir, z.number());
const entero = z.preprocess(convertir, z.number().int());
const numeroMin = (minimo) => z.preprocess(convertir, z.number().min(minimo));
const numeroPositivo = z.preprocess(convertir, z.number().gt(0));

const esFecha = (texto) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) return false;
  const fecha = new Date(`${texto}T00:00:00Z`);
  return !Number.isNaN(fecha.getTime()) && fecha.toISOString().slice(0, 10) === texto;
};
const fechaSchema = z.string().refine(esFecha, { message: "Fecha no válida (use AAAA-MM-DD)" });
const texto = z.string();

export const CategoriaIn = z.object({ nombre: texto });

export const DependenciaIn = z.object({ nombre: texto, descripcion: texto.nullish() });

export const CuadrillaIn = z.object({ nombre: texto, dependencia_id: entero.nullish() });

export const ProveedorIn = z.object({
  nombre: texto,
  nit: texto.nullish(),
  contacto: texto.nullish(),
  telefono: texto.nullish(),
  contrato_ref: texto.nullish(),
  monto_minimo_pedido: numeroMin(0).default(0),
});

export const ProductoIn = z.object({
  nombre: texto,
  categoria_id: entero,
  unidad: texto.default("unidad"),
  stock_minimo: numeroMin(0).default(0),
  despacho_mensual: numeroMin(0).default(0),
  dependencia_id: entero,
  proveedor_id: entero.nullish(),
});

export const PrecioIn = z.object({
  producto_id: entero,
  proveedor_id: entero,
  costo_unitario: numeroMin(0),
});

export const FacturaLineaIn = z.object({
  producto_id: entero,
  dependencia_id: entero,
  cantidad: numeroPositivo,
  costo_unitario: numeroMin(0),
});

export const FacturaIn = z.object({
  numero_factura: z.string().min(1).max(60),
  proveedor_id: entero,
  fecha: fechaSchema.nullish(),
  pedido_id: entero.nullish(),
  lineas: z.array(FacturaLineaIn),
});

export const DespachoIn = z.object({
  dependencia_id: entero,
  producto_id: entero,
  cantidad: numeroPositivo,
  fecha: fechaSchema.nullish(),
  cuadrilla_id: entero.nullish(),
  // Si la cantidad supera el stock facturado, solo se acepta marcando el faltante como negativo.
  confirmar_negativo: z.boolean().default(false),
  nota: texto.nullish(),
});

export const AjusteIn = z.object({
  producto_id: entero,
  cantidad: numero,
  fecha: fechaSchema.nullish(),
  motivo: z.string().min(3),
});

export const ConteoMensualIn = z.object({ cantidad_fisica: numeroMin(0) });

export const PedidoLineaIn = z.object({ producto_id: entero, cantidad: numeroPositivo });

export const PedidoIn = z.object({ proveedor_id: entero, lineas: z.array(PedidoLineaIn) });

/** Valida y devuelve los datos limpios, o responde 422 con el formato de FastAPI. */
export function validar(esquema, datos) {
  const resultado = esquema.safeParse(datos ?? {});
  if (resultado.success) return resultado.data;
  throw fallo(
    422,
    resultado.error.issues.map((issue) => ({
      loc: ["body", ...issue.path],
      msg: issue.message,
      type: issue.code,
    })),
  );
}

/** Como validar, pero el detalle es el primer mensaje (así responde /con-soporte). */
export function primerError(esquema, datos) {
  const resultado = esquema.safeParse(datos ?? {});
  if (resultado.success) return resultado.data;
  throw fallo(422, resultado.error.issues[0].message);
}
