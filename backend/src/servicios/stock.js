// Cálculos de conciliación, negativos y acumulación.
//
// Identidades que sostiene el modelo (se cumplen en cada operación):
//   stock_teorico = stock_facturado - cantidad_negativos
//   Stock Teórico (periodo) = Saldo inicial + Entradas facturadas - Salidas diarias + Ajustes
//   Δ = Conteo físico - Stock Teórico
//
// Como facturas, despachos y ajustes tienen fecha, el saldo de cualquier fecha se
// reconstruye desde el estado actual restando los movimientos posteriores a esa fecha.
import { filas, una } from "../db/pool.js";
import { cantidad, dinero } from "../util/numeros.js";
import { limitesPeriodo } from "./periodos.js";

export const ESTADOS_FILA = ["NEGATIVO", "OK", "SALIDA", "SOBRANTE", "PENDIENTE"];

const VACIO = { recibido: 0, despachado: 0, ajuste: 0, negativa: 0, cruzados: 0 };

/** Suma `columna` agrupada por producto, filtrando por fecha: desde (incluida) y hasta (excluida). */
async function agrupar(db, tabla, columna, fechaColumna, desde, hasta) {
  const condiciones = [];
  const valores = [];
  if (desde) {
    valores.push(desde);
    condiciones.push(`${fechaColumna} >= $${valores.length}`);
  }
  if (hasta) {
    valores.push(hasta);
    condiciones.push(`${fechaColumna} < $${valores.length}`);
  }
  const where = condiciones.length ? `WHERE ${condiciones.join(" AND ")}` : "";
  const rows = await filas(
    db,
    `SELECT producto_id, COALESCE(SUM(${columna}), 0) AS total FROM ${tabla} ${where} GROUP BY producto_id`,
    valores,
  );
  return new Map(rows.map((r) => [r.producto_id, Number(r.total)]));
}

/** Movimientos de todo el catálogo en un rango de fechas: cinco consultas agrupadas. */
export async function movimientosPorProducto(db, desde = null, hasta = null) {
  const recibido = await agrupar(db, "facturas_entrada", "cantidad", "fecha", desde, hasta);
  const despachado = await agrupar(db, "despachos_diarios", "cantidad", "fecha", desde, hasta);
  const ajuste = await agrupar(db, "ajustes", "cantidad", "fecha", desde, hasta);
  const negativa = await agrupar(db, "despachos_diarios", "cantidad_negativa", "fecha", desde, hasta);
  const cruzados = await agrupar(db, "facturas_entrada", "negativos_cruzados", "fecha", desde, hasta);

  const ids = new Set([...recibido.keys(), ...despachado.keys(), ...ajuste.keys(), ...negativa.keys(), ...cruzados.keys()]);
  const mapa = new Map();
  for (const id of ids) {
    mapa.set(id, {
      recibido: recibido.get(id) ?? 0,
      despachado: despachado.get(id) ?? 0,
      ajuste: ajuste.get(id) ?? 0,
      negativa: negativa.get(id) ?? 0,
      cruzados: cruzados.get(id) ?? 0,
    });
  }
  return mapa;
}

/** Clasifica una fila de conciliación. Rojo solo para sobrantes. */
export function clasificar(fisico, diferencia, negativos) {
  if (negativos > 0) return "NEGATIVO";
  if (fisico == null || diferencia == null) return "PENDIENTE";
  if (diferencia === 0) return "OK";
  return diferencia < 0 ? "SALIDA" : "SOBRANTE";
}

/** Fila de conciliación con sus valores derivados (estado y valores). */
export function fila(datos) {
  const { conteo_fisico: fisico, diferencia, cantidad_negativos: negativos, costo_unitario: costo } = datos;
  return {
    ...datos,
    estado: clasificar(fisico, diferencia, negativos),
    valor: fisico != null && costo != null ? dinero(fisico * costo) : null,
    valor_negativos: costo != null ? dinero(negativos * costo) : null,
  };
}

/** Filas tal como quedaron guardadas en un cierre. */
export function filasCierre(detalles) {
  return detalles.map((d) =>
    fila({
      producto_id: d.producto_id,
      nombre: d.nombre,
      categoria: d.categoria,
      dependencia: d.dependencia,
      proveedor: d.proveedor,
      unidad: d.unidad,
      stock_minimo: d.stock_minimo,
      saldo_inicial: d.saldo_inicial,
      recibido: d.recibido,
      despachado: d.despachado,
      ajuste: d.ajuste,
      stock_teorico: d.stock_teorico,
      cantidad_negativos: d.cantidad_negativos,
      conteo_fisico: d.conteo_fisico,
      diferencia: d.diferencia,
      costo_unitario: d.costo_unitario,
    }),
  );
}

/** Tabla de conciliación de un periodo calculada desde los movimientos (periodo abierto). */
export async function filasPeriodo(db, periodo) {
  const { inicio, fin } = limitesPeriodo(periodo);
  const conteo = await una(db, "SELECT id FROM conteos WHERE periodo = $1", [periodo]);
  const fisicos = new Map();
  if (conteo) {
    for (const d of await filas(db, "SELECT producto_id, cantidad_fisica FROM conteo_detalles WHERE conteo_id = $1", [conteo.id])) {
      fisicos.set(d.producto_id, d.cantidad_fisica);
    }
  }

  const desdeInicio = await movimientosPorProducto(db, inicio, null); // saldo al inicio del periodo
  const desdeFin = await movimientosPorProducto(db, fin, null); // negativos al cierre
  const enPeriodo = await movimientosPorProducto(db, inicio, fin);

  const productos = await filas(
    db,
    `SELECT p.id, p.nombre, p.unidad, p.stock_minimo, p.stock_facturado, p.cantidad_negativos, p.costo_promedio,
            c.nombre AS categoria, d.nombre AS dependencia, pr.nombre AS proveedor
       FROM productos p
       JOIN categorias c ON c.id = p.categoria_id
       JOIN dependencias d ON d.id = p.dependencia_id
       LEFT JOIN proveedores pr ON pr.id = p.proveedor_id
      ORDER BY p.nombre`,
  );

  return productos.map((p) => {
    const teoricoHoy = p.stock_facturado - p.cantidad_negativos;
    const mIni = desdeInicio.get(p.id) ?? VACIO;
    const saldo = cantidad(teoricoHoy - (mIni.recibido - mIni.despachado + mIni.ajuste));
    const mFin = desdeFin.get(p.id) ?? VACIO;
    const negativosFin = cantidad(p.cantidad_negativos - (mFin.negativa - mFin.cruzados));
    const m = enPeriodo.get(p.id) ?? VACIO;
    const teorico = cantidad(saldo + m.recibido - m.despachado + m.ajuste);
    const fisico = fisicos.has(p.id) ? fisicos.get(p.id) : null;
    const diferencia = fisico != null ? cantidad(fisico - teorico) : null;
    return fila({
      producto_id: p.id,
      nombre: p.nombre,
      categoria: p.categoria,
      dependencia: p.dependencia,
      proveedor: p.proveedor ?? null,
      unidad: p.unidad,
      stock_minimo: p.stock_minimo,
      saldo_inicial: saldo,
      recibido: m.recibido,
      despachado: m.despachado,
      ajuste: m.ajuste,
      stock_teorico: teorico,
      cantidad_negativos: negativosFin,
      conteo_fisico: fisico,
      diferencia,
      costo_unitario: p.costo_promedio,
    });
  });
}

/** Totales de la conciliación: valor de bodega, negativos y conteo por estado. */
export function resumenFilas(lista) {
  const estados = Object.fromEntries(ESTADOS_FILA.map((e) => [e, 0]));
  for (const f of lista) estados[f.estado] += 1;
  const suma = (valores) => dinero(valores.reduce((acc, v) => acc + v, 0));
  return {
    valor_bodega: suma(lista.filter((f) => f.valor != null).map((f) => f.valor)),
    valor_negativos: suma(lista.filter((f) => f.valor_negativos != null).map((f) => f.valor_negativos)),
    total_negativos: cantidad(lista.reduce((acc, f) => acc + f.cantidad_negativos, 0)),
    recibido: cantidad(lista.reduce((acc, f) => acc + f.recibido, 0)),
    despachado: cantidad(lista.reduce((acc, f) => acc + f.despachado, 0)),
    estados,
  };
}

/** Costo para valorar despachos: costo promedio; si no hay, el precio del proveedor principal. */
export async function referenciaCosto(db, producto) {
  if (producto.costo_promedio != null) return producto.costo_promedio;
  if (producto.proveedor_id != null) {
    const precio = await una(
      db,
      "SELECT costo_unitario FROM precios_proveedor WHERE producto_id = $1 AND proveedor_id = $2",
      [producto.id, producto.proveedor_id],
    );
    if (precio) return precio.costo_unitario;
  }
  return null;
}

/** Bolsa de acumulación: por proveedor, unidades pendientes (negativos + bajo mínimo) frente a su mínimo. */
export async function bolsaAcumulacion(db) {
  const precios = new Map(
    (await filas(db, "SELECT producto_id, proveedor_id, costo_unitario FROM precios_proveedor")).map((pp) => [
      `${pp.producto_id}-${pp.proveedor_id}`,
      pp.costo_unitario,
    ]),
  );
  const resultado = [];
  for (const proveedor of await filas(db, "SELECT id, nombre, monto_minimo_pedido FROM proveedores ORDER BY nombre")) {
    const items = [];
    let total = 0;
    const productos = await filas(
      db,
      `SELECT p.id, p.nombre, p.cantidad_negativos, p.stock_facturado, p.stock_minimo, p.despacho_mensual,
              p.costo_promedio, d.nombre AS dependencia
         FROM productos p JOIN dependencias d ON d.id = p.dependencia_id
        WHERE p.proveedor_id = $1 ORDER BY p.nombre`,
      [proveedor.id],
    );
    for (const p of productos) {
      let pendiente = p.cantidad_negativos;
      if (p.stock_facturado <= p.stock_minimo) {
        pendiente += Math.max(p.despacho_mensual + p.stock_minimo - p.stock_facturado, 0);
      }
      pendiente = cantidad(pendiente);
      if (pendiente <= 0) continue;
      const precio = precios.get(`${p.id}-${proveedor.id}`);
      const costo = precio !== undefined ? precio : p.costo_promedio;
      const subtotal = costo != null ? dinero(pendiente * costo) : null;
      if (subtotal != null) total += subtotal;
      items.push({
        producto_id: p.id,
        nombre: p.nombre,
        dependencia: p.dependencia,
        cantidad_negativos: p.cantidad_negativos,
        cantidad_sugerida: pendiente,
        costo_unitario: costo ?? null,
        subtotal,
      });
    }
    const minimo = proveedor.monto_minimo_pedido;
    total = dinero(total);
    resultado.push({
      proveedor_id: proveedor.id,
      proveedor: proveedor.nombre,
      monto_acumulado: total,
      monto_minimo: minimo,
      faltante: dinero(Math.max(minimo - total, 0)),
      alcanza_minimo: total >= minimo,
      items,
    });
  }
  return resultado;
}
