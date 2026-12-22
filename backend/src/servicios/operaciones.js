// Operaciones que cambian el inventario. Cada una es una transacción atómica (BEGIN/COMMIT o ROLLBACK).
//
// Reglas de la especificación que implementa este módulo:
// - Aislamiento por dependencia: un producto solo entra o sale por su dependencia (validado en servidor).
// - Despacho: si supera el stock facturado, solo se permite marcando el faltante como negativo.
// - Factura: primero liquida los negativos pendientes del producto; el remanente entra al stock facturado.
// - Costo promedio ponderado (CPP) al entrar mercancía facturada.
// - Periodos cerrados: no admiten movimientos con fecha de ese mes.
import { filas, transaccion, una } from "../db/pool.js";
import { fallo } from "../util/errores.js";
import { cantidad, dinero } from "../util/numeros.js";
import { hoyISO } from "../util/fechas.js";
import { filasPeriodo, referenciaCosto, resumenFilas } from "./stock.js";
import { exigirPeriodoAbierto, limitesPeriodo, periodoCerrado } from "./periodos.js";

function sinRepetidos(ids, mensaje) {
  if (new Set(ids).size !== ids.length) throw fallo(400, mensaje);
}

/** Bloquea las filas de productos (en orden de id) para que dos operaciones no se pisen. */
async function bloquearProductos(db, ids) {
  const rows = await filas(
    db,
    `SELECT id, nombre, dependencia_id, proveedor_id, stock_facturado, cantidad_negativos, costo_promedio
       FROM productos WHERE id = ANY($1::int[]) ORDER BY id FOR UPDATE`,
    [ids],
  );
  return new Map(rows.map((p) => [p.id, p]));
}

/** CPP = (Valor actual + Valor factura) / (Unidades actuales + Unidades factura). */
export function nuevoCostoPromedio(stockActual, costoActual, cant, costoFactura) {
  if (stockActual <= 0 || costoActual == null) return dinero(costoFactura);
  const total = stockActual + cant;
  return dinero((stockActual * costoActual + cant * costoFactura) / total);
}

// ---------------------------------------------------------------- Facturas (Paso 2)

/** Registra la factura. Si se entrega `soporte` (PDF original), se guarda en la misma transacción. */
export function registrarFactura(datos, soporte = null) {
  return transaccion(async (db) => {
    const proveedor = await una(db, "SELECT id, nombre FROM proveedores WHERE id = $1", [datos.proveedor_id]);
    if (!proveedor) throw fallo(400, "El proveedor no existe");
    if (datos.lineas.length === 0) throw fallo(400, "La factura no tiene líneas");
    const ids = datos.lineas.map((linea) => linea.producto_id);
    sinRepetidos(ids, "Hay productos repetidos en la factura");
    const fecha = datos.fecha ?? hoyISO();
    await exigirPeriodoAbierto(db, fecha);

    const repetida = await una(
      db,
      "SELECT id FROM facturas_entrada WHERE proveedor_id = $1 AND numero_factura = $2 LIMIT 1",
      [proveedor.id, datos.numero_factura],
    );
    if (repetida) throw fallo(409, `La factura ${datos.numero_factura} ya fue registrada`);

    let pedido = null;
    if (datos.pedido_id != null) {
      pedido = await una(db, "SELECT id, numero_orden, estado, proveedor_id FROM pedidos WHERE id = $1", [datos.pedido_id]);
      if (!pedido) throw fallo(404, "El pedido no existe");
      if (pedido.estado !== "VERIFICADO_CONTRATO") {
        throw fallo(400, `El pedido ${pedido.numero_orden} debe estar verificado contra contrato antes de facturarse`);
      }
      if (pedido.proveedor_id !== proveedor.id) {
        throw fallo(400, "La factura y el pedido son de proveedores distintos");
      }
      const enPedido = new Set(
        (await filas(db, "SELECT producto_id FROM pedido_lineas WHERE pedido_id = $1", [pedido.id])).map((l) => l.producto_id),
      );
      if (!ids.every((id) => enPedido.has(id))) {
        throw fallo(400, "La factura incluye productos que no están en el pedido");
      }
    }

    const productos = await bloquearProductos(db, ids);
    if (productos.size !== ids.length) throw fallo(400, "Hay productos que no existen");

    const resultado = [];
    for (const linea of datos.lineas) {
      const p = productos.get(linea.producto_id);
      if (p.dependencia_id !== linea.dependencia_id) {
        throw fallo(400, `'${p.nombre}' pertenece a otra dependencia; no puede ingresar por esta`);
      }
      if (linea.cantidad <= 0) throw fallo(400, "La cantidad debe ser mayor a cero");
      if (linea.costo_unitario < 0) throw fallo(400, "El costo unitario no puede ser negativo");

      const cruzados = Math.min(linea.cantidad, p.cantidad_negativos);
      const remanente = cantidad(linea.cantidad - cruzados);
      let costoPromedio = p.costo_promedio;
      let stockFacturado = p.stock_facturado;
      if (remanente > 0) {
        costoPromedio = nuevoCostoPromedio(p.stock_facturado, p.costo_promedio, remanente, linea.costo_unitario);
        stockFacturado = cantidad(p.stock_facturado + remanente);
      }
      const negativosNuevos = cantidad(p.cantidad_negativos - cruzados);
      await db.query(
        "UPDATE productos SET stock_facturado = $2, cantidad_negativos = $3, costo_promedio = $4 WHERE id = $1",
        [p.id, stockFacturado, negativosNuevos, costoPromedio],
      );
      await db.query(
        `INSERT INTO facturas_entrada (numero_factura, fecha, proveedor_id, dependencia_id, producto_id, pedido_id,
                                       cantidad, costo_unitario, negativos_cruzados)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          datos.numero_factura,
          fecha,
          proveedor.id,
          linea.dependencia_id,
          p.id,
          pedido ? pedido.id : null,
          linea.cantidad,
          linea.costo_unitario,
          cruzados,
        ],
      );
      Object.assign(p, { stock_facturado: stockFacturado, cantidad_negativos: negativosNuevos, costo_promedio: costoPromedio });
      resultado.push({
        producto_id: p.id,
        nombre: p.nombre,
        cantidad: linea.cantidad,
        negativos_cruzados: cruzados,
        ingresa_a_stock: remanente,
        stock_facturado: stockFacturado,
        cantidad_negativos: negativosNuevos,
        costo_promedio: costoPromedio,
      });
    }

    if (pedido) {
      await db.query("UPDATE pedidos SET estado = 'FACTURADO' WHERE id = $1", [pedido.id]);
    }

    let soporteId = null;
    if (soporte) {
      const fila = await una(
        db,
        `INSERT INTO facturas_soporte (numero_factura, proveedor_id, nombre_archivo, tipo_contenido, contenido)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [datos.numero_factura, proveedor.id, soporte.nombre_archivo, soporte.tipo_contenido, soporte.contenido],
      );
      soporteId = fila.id;
    }

    return {
      numero_factura: datos.numero_factura,
      proveedor: proveedor.nombre,
      fecha,
      lineas: resultado,
      ...(soporte ? { soporte_id: soporteId } : {}),
    };
  });
}

// ---------------------------------------------------------------- Despachos (Paso 3)

export function registrarDespacho(datos) {
  return transaccion(async (db) => {
    const dependencia = await una(db, "SELECT id, nombre FROM dependencias WHERE id = $1", [datos.dependencia_id]);
    if (!dependencia) throw fallo(400, "La dependencia no existe");
    const fecha = datos.fecha ?? hoyISO();
    await exigirPeriodoAbierto(db, fecha);
    if (datos.cantidad <= 0) throw fallo(400, "La cantidad debe ser mayor a cero");
    if (datos.cuadrilla_id != null) {
      const cuadrilla = await una(db, "SELECT id, dependencia_id FROM cuadrillas WHERE id = $1", [datos.cuadrilla_id]);
      if (!cuadrilla || cuadrilla.dependencia_id !== dependencia.id) {
        throw fallo(400, "La cuadrilla no pertenece a esta dependencia");
      }
    }

    const p = (await bloquearProductos(db, [datos.producto_id])).get(datos.producto_id);
    if (!p) throw fallo(400, "El producto no existe");
    if (p.dependencia_id !== dependencia.id) {
      throw fallo(400, `'${p.nombre}' pertenece a otra dependencia; no puede despacharse a ${dependencia.nombre}`);
    }

    const costo = await referenciaCosto(db, p);
    if (costo == null) {
      throw fallo(400, `'${p.nombre}' no tiene costo: registre una factura o un precio de proveedor primero`);
    }

    const disponible = p.stock_facturado;
    let negativa = 0;
    if (datos.cantidad > disponible) {
      if (!datos.confirmar_negativo) {
        throw fallo(
          400,
          `Stock facturado insuficiente de '${p.nombre}': disponible ${disponible}. ` +
            "Si el material existe físicamente sin factura, confirme el faltante como negativo",
        );
      }
      negativa = cantidad(datos.cantidad - disponible);
    }

    const stockNuevo = cantidad(p.stock_facturado - (datos.cantidad - negativa));
    const negativosNuevos = cantidad(p.cantidad_negativos + negativa);
    await db.query("UPDATE productos SET stock_facturado = $2, cantidad_negativos = $3 WHERE id = $1", [
      p.id,
      stockNuevo,
      negativosNuevos,
    ]);
    const despacho = await una(
      db,
      `INSERT INTO despachos_diarios (fecha, dependencia_id, cuadrilla_id, producto_id, cantidad, cantidad_negativa,
                                      es_negativo, costo_unitario, costo_total, nota)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING id, fecha, cantidad, cantidad_negativa, es_negativo, costo_total`,
      [
        fecha,
        dependencia.id,
        datos.cuadrilla_id ?? null,
        p.id,
        datos.cantidad,
        negativa,
        negativa > 0,
        costo,
        dinero(datos.cantidad * costo),
        datos.nota ?? null,
      ],
    );
    return {
      id: despacho.id,
      fecha: despacho.fecha,
      dependencia: dependencia.nombre,
      producto: p.nombre,
      cantidad: despacho.cantidad,
      cantidad_negativa: despacho.cantidad_negativa,
      es_negativo: despacho.es_negativo,
      costo_total: despacho.costo_total,
      stock_facturado: stockNuevo,
      cantidad_negativos: negativosNuevos,
    };
  });
}

// ---------------------------------------------------------------- Ajustes

export function registrarAjuste(datos) {
  return transaccion(async (db) => {
    const fecha = datos.fecha ?? hoyISO();
    await exigirPeriodoAbierto(db, fecha);
    if (datos.cantidad === 0) throw fallo(400, "El ajuste no puede ser cero");
    const p = (await bloquearProductos(db, [datos.producto_id])).get(datos.producto_id);
    if (!p) throw fallo(400, "El producto no existe");
    const nuevo = cantidad(p.stock_facturado + datos.cantidad);
    if (nuevo < 0) {
      throw fallo(400, `El ajuste dejaría el stock de '${p.nombre}' en negativo (${nuevo})`);
    }
    await db.query("UPDATE productos SET stock_facturado = $2 WHERE id = $1", [p.id, nuevo]);
    await db.query("INSERT INTO ajustes (fecha, producto_id, cantidad, motivo) VALUES ($1, $2, $3, $4)", [
      fecha,
      p.id,
      datos.cantidad,
      datos.motivo,
    ]);
    return { producto: p.nombre, cantidad: datos.cantidad, stock_facturado: nuevo };
  });
}

// ---------------------------------------------------------------- Pedidos (Paso 1)

async function precioPactado(db, productoId, proveedorId) {
  const fila = await una(
    db,
    "SELECT costo_unitario FROM precios_proveedor WHERE producto_id = $1 AND proveedor_id = $2",
    [productoId, proveedorId],
  );
  return fila ? fila.costo_unitario : null;
}

async function totalPedido(db, pedidoId) {
  const lineas = await filas(db, "SELECT cantidad, costo_unitario FROM pedido_lineas WHERE pedido_id = $1", [pedidoId]);
  return dinero(lineas.reduce((acc, l) => acc + l.cantidad * l.costo_unitario, 0));
}

async function agregarLineas(db, pedidoId, proveedorId, lineas) {
  sinRepetidos(
    lineas.map((l) => l.producto_id),
    "Hay productos repetidos en el pedido",
  );
  const existentes = new Map(
    (await filas(db, "SELECT id, producto_id FROM pedido_lineas WHERE pedido_id = $1", [pedidoId])).map((l) => [
      l.producto_id,
      l.id,
    ]),
  );
  for (const linea of lineas) {
    if (linea.cantidad <= 0) throw fallo(400, "La cantidad debe ser mayor a cero");
    const costo = await precioPactado(db, linea.producto_id, proveedorId);
    if (costo == null) {
      throw fallo(400, `El proveedor no tiene precio pactado para el producto ${linea.producto_id}`);
    }
    if (existentes.has(linea.producto_id)) {
      await db.query("UPDATE pedido_lineas SET cantidad = $2, costo_unitario = $3 WHERE id = $1", [
        existentes.get(linea.producto_id),
        linea.cantidad,
        costo,
      ]);
    } else {
      await db.query(
        "INSERT INTO pedido_lineas (pedido_id, producto_id, cantidad, costo_unitario) VALUES ($1, $2, $3, $4)",
        [pedidoId, linea.producto_id, linea.cantidad, costo],
      );
    }
  }
}

/** Crea el pedido. Queda ACUMULANDO si no alcanza el monto mínimo del proveedor. Devuelve su id. */
export function crearPedido(datos) {
  return transaccion(async (db) => {
    const proveedor = await una(db, "SELECT id, monto_minimo_pedido FROM proveedores WHERE id = $1", [datos.proveedor_id]);
    if (!proveedor) throw fallo(400, "El proveedor no existe");
    if (datos.lineas.length === 0) throw fallo(400, "El pedido no tiene líneas");

    const pedido = await una(
      db,
      "INSERT INTO pedidos (proveedor_id, estado) VALUES ($1, 'ACUMULANDO') RETURNING id",
      [proveedor.id],
    );
    await agregarLineas(db, pedido.id, proveedor.id, datos.lineas);
    const numeroOrden = `OP-${String(pedido.id).padStart(6, "0")}`;
    const total = await totalPedido(db, pedido.id);
    const estado = total >= proveedor.monto_minimo_pedido ? "PENDIENTE" : "ACUMULANDO";
    await db.query("UPDATE pedidos SET numero_orden = $2, estado = $3 WHERE id = $1", [pedido.id, numeroOrden, estado]);
    return pedido.id;
  });
}

export function agregarLineasPedido(pedidoId, lineas) {
  return transaccion(async (db) => {
    const pedido = await una(db, "SELECT id, estado, proveedor_id FROM pedidos WHERE id = $1", [pedidoId]);
    if (pedido.estado !== "ACUMULANDO") {
      throw fallo(400, "Solo se pueden modificar pedidos en ACUMULANDO");
    }
    await agregarLineas(db, pedido.id, pedido.proveedor_id, lineas);
    return pedido.id;
  });
}

/** ACUMULANDO -> PENDIENTE, solo si el monto alcanza el mínimo del proveedor. */
export function emitirPedido(pedidoId) {
  return transaccion(async (db) => {
    const pedido = await una(db, "SELECT id, estado, proveedor_id FROM pedidos WHERE id = $1", [pedidoId]);
    if (pedido.estado !== "ACUMULANDO") throw fallo(400, `El pedido ya está en estado ${pedido.estado}`);
    const proveedor = await una(db, "SELECT nombre, monto_minimo_pedido FROM proveedores WHERE id = $1", [
      pedido.proveedor_id,
    ]);
    const total = await totalPedido(db, pedido.id);
    if (total < proveedor.monto_minimo_pedido) {
      const faltan = dinero(proveedor.monto_minimo_pedido - total).toFixed(2);
      throw fallo(400, `Monto insuficiente: faltan ${faltan} para el mínimo de ${proveedor.nombre}`);
    }
    await db.query("UPDATE pedidos SET estado = 'PENDIENTE' WHERE id = $1", [pedido.id]);
    return pedido.id;
  });
}

/** PENDIENTE -> VERIFICADO_CONTRATO: precios y referencia de contrato deben coincidir con lo pactado. */
export function verificarContrato(pedidoId) {
  return transaccion(async (db) => {
    const pedido = await una(db, "SELECT id, estado, proveedor_id FROM pedidos WHERE id = $1", [pedidoId]);
    if (pedido.estado !== "PENDIENTE") {
      throw fallo(400, `Solo un pedido PENDIENTE puede verificarse (estado ${pedido.estado})`);
    }
    const proveedor = await una(db, "SELECT contrato_ref FROM proveedores WHERE id = $1", [pedido.proveedor_id]);
    if (!proveedor.contrato_ref) {
      throw fallo(400, "El proveedor no tiene referencia de contrato registrada");
    }
    const lineas = await filas(
      db,
      `SELECT pl.producto_id, pl.costo_unitario, p.nombre
         FROM pedido_lineas pl JOIN productos p ON p.id = pl.producto_id
        WHERE pl.pedido_id = $1 ORDER BY pl.id`,
      [pedido.id],
    );
    const diferencias = [];
    for (const linea of lineas) {
      const pactado = await precioPactado(db, linea.producto_id, pedido.proveedor_id);
      if (pactado == null || pactado !== linea.costo_unitario) diferencias.push(linea.nombre);
    }
    if (diferencias.length) {
      throw fallo(400, "El costo del pedido no coincide con el contrato en: " + diferencias.join(", "));
    }
    await db.query("UPDATE pedidos SET estado = 'VERIFICADO_CONTRATO' WHERE id = $1", [pedido.id]);
    return pedido.id;
  });
}

/** Un pedido con sus líneas, como lo devuelve la API. */
export async function pedidoCompleto(db, pedidoId) {
  const pedido = await una(
    db,
    `SELECT pe.id, pe.numero_orden, pe.fecha, pe.estado, pe.proveedor_id, pr.nombre AS proveedor,
            pr.monto_minimo_pedido AS monto_minimo
       FROM pedidos pe JOIN proveedores pr ON pr.id = pe.proveedor_id WHERE pe.id = $1`,
    [pedidoId],
  );
  const lineas = (
    await filas(
      db,
      `SELECT pl.producto_id, p.nombre, pl.cantidad, pl.costo_unitario
         FROM pedido_lineas pl JOIN productos p ON p.id = pl.producto_id
        WHERE pl.pedido_id = $1 ORDER BY pl.id`,
      [pedidoId],
    )
  ).map((l) => ({ ...l, subtotal: dinero(l.cantidad * l.costo_unitario) }));
  return {
    ...pedido,
    lineas,
    total: dinero(lineas.reduce((acc, l) => acc + l.subtotal, 0)),
  };
}

// ---------------------------------------------------------------- Cierre mensual (Paso 4)

export function cerrarPeriodo(periodo) {
  return transaccion(async (db) => {
    limitesPeriodo(periodo);
    if (await periodoCerrado(db, periodo)) {
      throw fallo(409, `El periodo ${periodo} ya está cerrado`);
    }
    if (!(await una(db, "SELECT id FROM conteos WHERE periodo = $1", [periodo]))) {
      throw fallo(400, `No hay conteo físico para ${periodo}`);
    }

    const filasMes = await filasPeriodo(db, periodo);
    const faltan = filasMes.filter((f) => f.conteo_fisico == null).map((f) => f.nombre);
    if (faltan.length) {
      throw fallo(
        400,
        "Falta el conteo físico de: " + faltan.slice(0, 20).join(", ") + (faltan.length > 20 ? " …" : ""),
      );
    }

    const resumen = resumenFilas(filasMes);
    const cierre = await una(
      db,
      `INSERT INTO cierres_mensuales (mes_periodo, valor_total_bodega, total_negativos, valor_negativos)
       VALUES ($1, $2, $3, $4) RETURNING id, mes_periodo, fecha_cierre, valor_total_bodega`,
      [periodo, resumen.valor_bodega, resumen.total_negativos, resumen.valor_negativos],
    );
    for (const f of filasMes) {
      await db.query(
        `INSERT INTO cierre_detalles (cierre_id, producto_id, nombre, categoria, dependencia, proveedor, unidad,
            stock_minimo, saldo_inicial, recibido, despachado, ajuste, stock_teorico, cantidad_negativos,
            conteo_fisico, diferencia, estado, costo_unitario, valor, valor_negativos)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)`,
        [
          cierre.id, f.producto_id, f.nombre, f.categoria, f.dependencia, f.proveedor, f.unidad,
          f.stock_minimo, f.saldo_inicial, f.recibido, f.despachado, f.ajuste, f.stock_teorico,
          f.cantidad_negativos, f.conteo_fisico, f.diferencia, f.estado, f.costo_unitario, f.valor,
          f.valor_negativos,
        ],
      );
    }
    return cierre;
  });
}
