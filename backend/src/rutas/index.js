import { Router } from "express";
import rutasAjustes from "./ajustes.js";
import rutasCatalogos from "./catalogos.js";
import rutasCierres from "./cierres.js";
import rutasConteoMensual from "./conteoMensual.js";
import rutasDependencias from "./dependencias.js";
import rutasDespachos from "./despachos.js";
import rutasEdicion from "./edicion.js";
import rutasFacturas from "./facturas.js";
import rutasHistorial from "./historial.js";
import rutasInventario from "./inventario.js";
import rutasPedidos from "./pedidos.js";
import rutasPrecios from "./precios.js";
import rutasStock from "./stock.js";

/** Todas las rutas bajo /api. */
export function crearRutas({ extraerPaginas } = {}) {
  const r = Router();
  r.use(rutasCatalogos());
  r.use(rutasDependencias());
  r.use(rutasPrecios());
  r.use(rutasEdicion());
  r.use(rutasFacturas({ extraerPaginas }));
  r.use(rutasDespachos());
  r.use(rutasAjustes());
  r.use(rutasHistorial());
  r.use(rutasStock());
  r.use(rutasPedidos());
  r.use(rutasInventario());
  r.use(rutasCierres());
  r.use(rutasConteoMensual());
  return r;
}
