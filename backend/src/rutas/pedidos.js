import { Router } from "express";
import { filas, pool, una } from "../db/pool.js";
import { PedidoIn, PedidoLineaIn, validar } from "../esquemas.js";
import { z } from "zod";
import {
  agregarLineasPedido,
  crearPedido,
  emitirPedido,
  pedidoCompleto,
  verificarContrato,
} from "../servicios/operaciones.js";
import { bolsaAcumulacion } from "../servicios/stock.js";
import { fallo } from "../util/errores.js";
import { idRuta } from "../util/parametros.js";

/** Comprueba que el pedido exista (404) antes de operar sobre él. */
async function exigirPedido(id) {
  if (!(await una(pool, "SELECT id FROM pedidos WHERE id = $1", [id]))) {
    throw fallo(404, "El pedido no existe");
  }
  return id;
}

export default function rutasPedidos() {
  const r = Router();

  r.get("/pedidos", async (req, res) => {
    const estado = req.query.estado !== undefined ? String(req.query.estado) : null;
    const condicion = estado === null ? "" : "WHERE estado = $1";
    const filasPedidos = await filas(
      pool,
      `SELECT id FROM pedidos ${condicion} ORDER BY fecha DESC, id DESC`,
      estado === null ? [] : [estado],
    );
    const pedidos = [];
    for (const f of filasPedidos) pedidos.push(await pedidoCompleto(pool, f.id));
    res.json(pedidos);
  });

  /** Crea el pedido. Queda ACUMULANDO si no alcanza el monto mínimo del proveedor. */
  r.post("/pedidos", async (req, res) => {
    const datos = validar(PedidoIn, req.body);
    const id = await crearPedido(datos);
    res.status(201).json(await pedidoCompleto(pool, id));
  });

  r.get("/pedidos/:id", async (req, res) => {
    const id = await exigirPedido(idRuta(req.params.id, "pedido_id"));
    res.json(await pedidoCompleto(pool, id));
  });

  /** Agrega o actualiza líneas de un pedido ACUMULANDO. */
  r.post("/pedidos/:id/lineas", async (req, res) => {
    // El cuerpo se valida antes de buscar el pedido, como hace FastAPI (422 antes que 404).
    const pedidoId = idRuta(req.params.id, "pedido_id");
    const lineas = validar(z.array(PedidoLineaIn), req.body);
    const id = await exigirPedido(pedidoId);
    const actualizado = await agregarLineasPedido(id, lineas);
    res.json(await pedidoCompleto(pool, actualizado));
  });

  /** ACUMULANDO -> PENDIENTE, cuando el monto alcanza el mínimo del proveedor. */
  r.post("/pedidos/:id/emitir", async (req, res) => {
    const id = await exigirPedido(idRuta(req.params.id, "pedido_id"));
    res.json(await pedidoCompleto(pool, await emitirPedido(id)));
  });

  /** PENDIENTE -> VERIFICADO_CONTRATO. Precios y referencia de contrato deben coincidir. */
  r.post("/pedidos/:id/verificar-contrato", async (req, res) => {
    const id = await exigirPedido(idRuta(req.params.id, "pedido_id"));
    res.json(await pedidoCompleto(pool, await verificarContrato(id)));
  });

  /** Bolsa de acumulación para Pedido Mayor: negativos y bajo mínimo, por proveedor, frente al mínimo. */
  r.get("/acumulacion", async (req, res) => {
    res.json(await bolsaAcumulacion(pool));
  });

  return r;
}
