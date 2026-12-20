"""Adapta el esquema a la especificación: dependencias, negativos, facturas, despachos,
ajustes, costo promedio, pedidos con estados y cierres mensuales inmutables.

Conserva los datos existentes: los movimientos antiguos se pasan a las tablas nuevas
(entrada -> facturas_entrada, salida -> despachos_diarios, ajuste -> ajustes) y el stock
vigente se recalcula desde el último conteo, como lo hacía el sistema anterior.

Revision ID: e5a1f0c9b2d7
Revises: c3dd5ec1df70
Create Date: 2026-12-15 10:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "e5a1f0c9b2d7"
down_revision: Union[str, None] = "c3dd5ec1df70"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

CANT = sa.Numeric(14, 3)
DINERO = sa.Numeric(14, 2)


def upgrade() -> None:
    # 1. Áreas pasan a ser dependencias (la tabla y las llaves foráneas se conservan).
    op.rename_table("areas", "dependencias")
    op.add_column("dependencias", sa.Column("descripcion", sa.Text(), nullable=True))
    op.alter_column("productos", "area_id", new_column_name="dependencia_id")
    op.alter_column("cuadrillas", "area_id", new_column_name="dependencia_id")

    # 2. Proveedores: NIT, contrato y monto mínimo para el Pedido Mayor.
    op.add_column("proveedores", sa.Column("nit", sa.String(30), nullable=True))
    op.add_column("proveedores", sa.Column("contrato_ref", sa.String(100), nullable=True))
    op.add_column(
        "proveedores",
        sa.Column("monto_minimo_pedido", DINERO, nullable=False, server_default="0"),
    )
    op.create_check_constraint(
        "ck_proveedores_monto_minimo_no_negativo", "proveedores", "monto_minimo_pedido >= 0"
    )

    # 3. Productos: dependencia obligatoria, proveedor principal, stock facturado, negativos y CPP.
    op.execute(
        "INSERT INTO dependencias (nombre, descripcion) "
        "SELECT 'Sin asignar', 'Creada al migrar para productos que no tenían área' "
        "WHERE EXISTS (SELECT 1 FROM productos WHERE dependencia_id IS NULL) "
        "ON CONFLICT (nombre) DO NOTHING"
    )
    op.execute(
        "UPDATE productos SET dependencia_id = (SELECT id FROM dependencias WHERE nombre = 'Sin asignar') "
        "WHERE dependencia_id IS NULL"
    )
    op.alter_column("productos", "dependencia_id", nullable=False)
    op.create_index("ix_productos_dependencia_id", "productos", ["dependencia_id"])
    op.add_column("productos", sa.Column("proveedor_id", sa.Integer(), nullable=True))
    op.create_foreign_key("productos_proveedor_id_fkey", "productos", "proveedores", ["proveedor_id"], ["id"])
    op.execute(
        "UPDATE productos p SET proveedor_id = (SELECT pp.proveedor_id FROM precios_proveedor pp "
        "WHERE pp.producto_id = p.id ORDER BY pp.id LIMIT 1)"
    )
    op.add_column("productos", sa.Column("stock_facturado", CANT, nullable=False, server_default="0"))
    op.add_column("productos", sa.Column("cantidad_negativos", CANT, nullable=False, server_default="0"))
    op.add_column("productos", sa.Column("costo_promedio", DINERO, nullable=True))
    # Costo inicial: el último costo de entrada registrado.
    op.execute(
        "UPDATE productos p SET costo_promedio = (SELECT m.costo_unitario FROM movimientos m "
        "WHERE m.producto_id = p.id AND m.tipo = 'ENTRADA' AND m.costo_unitario IS NOT NULL "
        "ORDER BY m.fecha DESC, m.id DESC LIMIT 1)"
    )
    op.create_check_constraint("ck_productos_stock_facturado_no_negativo", "productos", "stock_facturado >= 0")
    op.create_check_constraint("ck_productos_cantidad_negativos_no_negativa", "productos", "cantidad_negativos >= 0")
    op.create_check_constraint("ck_productos_stock_minimo_no_negativo", "productos", "stock_minimo >= 0")
    op.create_check_constraint("ck_productos_despacho_mensual_no_negativo", "productos", "despacho_mensual >= 0")
    op.create_check_constraint(
        "ck_productos_costo_no_negativo", "productos", "costo_promedio IS NULL OR costo_promedio >= 0"
    )

    # 4. Pedidos: número de orden y estados de la especificación.
    op.add_column("pedidos", sa.Column("numero_orden", sa.String(20), nullable=True))
    op.execute("UPDATE pedidos SET numero_orden = 'OP-' || lpad(id::text, 6, '0')")
    op.execute("UPDATE pedidos SET estado = CASE WHEN estado = 'recibido' THEN 'FACTURADO' ELSE 'PENDIENTE' END")
    op.create_unique_constraint("pedidos_numero_orden_key", "pedidos", ["numero_orden"])
    op.create_check_constraint("ck_pedido_lineas_cantidad_positiva", "pedido_lineas", "cantidad > 0")

    # 5. Tablas nuevas.
    op.create_table(
        "facturas_entrada",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("numero_factura", sa.String(60), nullable=False),
        sa.Column("fecha", sa.Date(), nullable=False, index=True),
        sa.Column("proveedor_id", sa.Integer(), sa.ForeignKey("proveedores.id"), nullable=False),
        sa.Column("dependencia_id", sa.Integer(), sa.ForeignKey("dependencias.id"), nullable=False),
        sa.Column("producto_id", sa.Integer(), sa.ForeignKey("productos.id"), nullable=False, index=True),
        sa.Column("pedido_id", sa.Integer(), sa.ForeignKey("pedidos.id"), nullable=True),
        sa.Column("cantidad", CANT, nullable=False),
        sa.Column("costo_unitario", DINERO, nullable=False),
        sa.Column("negativos_cruzados", CANT, nullable=False, server_default="0"),
        sa.Column("registrado", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("proveedor_id", "numero_factura", "producto_id"),
        sa.CheckConstraint("cantidad > 0", name="ck_facturas_cantidad_positiva"),
        sa.CheckConstraint("costo_unitario >= 0", name="ck_facturas_costo_no_negativo"),
        sa.CheckConstraint(
            "negativos_cruzados >= 0 AND negativos_cruzados <= cantidad",
            name="ck_facturas_negativos_cruzados_validos",
        ),
    )
    op.create_table(
        "despachos_diarios",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("fecha", sa.Date(), nullable=False, index=True),
        sa.Column("dependencia_id", sa.Integer(), sa.ForeignKey("dependencias.id"), nullable=False, index=True),
        sa.Column("cuadrilla_id", sa.Integer(), sa.ForeignKey("cuadrillas.id"), nullable=True),
        sa.Column("producto_id", sa.Integer(), sa.ForeignKey("productos.id"), nullable=False, index=True),
        sa.Column("cantidad", CANT, nullable=False),
        sa.Column("cantidad_negativa", CANT, nullable=False, server_default="0"),
        sa.Column("es_negativo", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("costo_unitario", DINERO, nullable=False),
        sa.Column("costo_total", DINERO, nullable=False),
        sa.Column("nota", sa.Text(), nullable=True),
        sa.Column("registrado", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("cantidad > 0", name="ck_despachos_cantidad_positiva"),
        sa.CheckConstraint(
            "cantidad_negativa >= 0 AND cantidad_negativa <= cantidad",
            name="ck_despachos_cantidad_negativa_valida",
        ),
        sa.CheckConstraint("costo_unitario >= 0", name="ck_despachos_costo_no_negativo"),
    )
    op.create_table(
        "ajustes",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("fecha", sa.Date(), nullable=False, index=True),
        sa.Column("producto_id", sa.Integer(), sa.ForeignKey("productos.id"), nullable=False, index=True),
        sa.Column("cantidad", CANT, nullable=False),
        sa.Column("motivo", sa.Text(), nullable=False),
        sa.Column("registrado", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("cantidad <> 0", name="ck_ajustes_cantidad_no_cero"),
    )
    op.create_table(
        "cierres_mensuales",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("mes_periodo", sa.String(7), nullable=False, unique=True),
        sa.Column("fecha_cierre", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        sa.Column("valor_total_bodega", DINERO, nullable=False),
        sa.Column("total_negativos", CANT, nullable=False),
        sa.Column("valor_negativos", DINERO, nullable=False),
    )
    op.create_table(
        "cierre_detalles",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("cierre_id", sa.Integer(), sa.ForeignKey("cierres_mensuales.id"), nullable=False),
        sa.Column("producto_id", sa.Integer(), sa.ForeignKey("productos.id"), nullable=False),
        sa.Column("nombre", sa.String(200), nullable=False),
        sa.Column("categoria", sa.String(120), nullable=False),
        sa.Column("dependencia", sa.String(150), nullable=False),
        sa.Column("proveedor", sa.String(150), nullable=True),
        sa.Column("unidad", sa.String(30), nullable=False),
        sa.Column("stock_minimo", CANT, nullable=False),
        sa.Column("saldo_inicial", CANT, nullable=False),
        sa.Column("recibido", CANT, nullable=False),
        sa.Column("despachado", CANT, nullable=False),
        sa.Column("ajuste", CANT, nullable=False),
        sa.Column("stock_teorico", CANT, nullable=False),
        sa.Column("cantidad_negativos", CANT, nullable=False),
        sa.Column("conteo_fisico", CANT, nullable=False),
        sa.Column("diferencia", CANT, nullable=False),
        sa.Column("estado", sa.String(20), nullable=False),
        sa.Column("costo_unitario", DINERO, nullable=True),
        sa.Column("valor", DINERO, nullable=True),
        sa.Column("valor_negativos", DINERO, nullable=True),
        sa.UniqueConstraint("cierre_id", "producto_id"),
    )

    # 6. Pasar los movimientos antiguos a las tablas nuevas.
    op.execute(
        "INSERT INTO proveedores (nombre, monto_minimo_pedido) "
        "SELECT 'Histórico sin proveedor', 0 FROM movimientos m "
        "JOIN productos p ON p.id = m.producto_id "
        "WHERE m.tipo = 'ENTRADA' AND m.proveedor_id IS NULL AND p.proveedor_id IS NULL "
        "LIMIT 1 ON CONFLICT (nombre) DO NOTHING"
    )
    op.execute(
        "INSERT INTO facturas_entrada (numero_factura, fecha, proveedor_id, dependencia_id, producto_id, "
        "cantidad, costo_unitario, negativos_cruzados) "
        "SELECT 'LEGADO-' || m.id, m.fecha::date, "
        "COALESCE(m.proveedor_id, p.proveedor_id, (SELECT id FROM proveedores WHERE nombre = 'Histórico sin proveedor')), "
        "p.dependencia_id, m.producto_id, m.cantidad, COALESCE(m.costo_unitario, 0), 0 "
        "FROM movimientos m JOIN productos p ON p.id = m.producto_id WHERE m.tipo = 'ENTRADA'"
    )
    op.execute(
        "INSERT INTO despachos_diarios (fecha, dependencia_id, cuadrilla_id, producto_id, cantidad, "
        "cantidad_negativa, es_negativo, costo_unitario, costo_total, nota) "
        "SELECT m.fecha::date, p.dependencia_id, m.cuadrilla_id, m.producto_id, m.cantidad, 0, false, "
        "COALESCE(m.costo_unitario, 0), ROUND(m.cantidad * COALESCE(m.costo_unitario, 0), 2), m.observacion "
        "FROM movimientos m JOIN productos p ON p.id = m.producto_id WHERE m.tipo = 'SALIDA'"
    )
    op.execute(
        "INSERT INTO ajustes (fecha, producto_id, cantidad, motivo) "
        "SELECT m.fecha::date, m.producto_id, m.cantidad, COALESCE(m.observacion, 'Ajuste histórico') "
        "FROM movimientos m WHERE m.tipo = 'AJUSTE' AND m.cantidad <> 0"
    )

    # 7. Stock vigente: último conteo + movimientos posteriores (misma regla que tenía el sistema).
    # Si el resultado es negativo (solo posible por ajustes antiguos), la diferencia pasa a negativos.
    op.execute(
        """
        WITH base AS (
            SELECT p.id AS producto_id,
                   COALESCE((SELECT cd.cantidad_fisica FROM conteo_detalles cd JOIN conteos c ON c.id = cd.conteo_id
                             WHERE cd.producto_id = p.id ORDER BY c.fecha DESC, c.id DESC LIMIT 1), 0) AS qty,
                   (SELECT c.fecha FROM conteo_detalles cd JOIN conteos c ON c.id = cd.conteo_id
                    WHERE cd.producto_id = p.id ORDER BY c.fecha DESC, c.id DESC LIMIT 1) AS desde
            FROM productos p
        ), total AS (
            SELECT b.producto_id,
                   b.qty + COALESCE(SUM(CASE m.tipo WHEN 'ENTRADA' THEN m.cantidad
                                                    WHEN 'SALIDA' THEN -m.cantidad
                                                    ELSE m.cantidad END), 0) AS valor
            FROM base b
            LEFT JOIN movimientos m ON m.producto_id = b.producto_id
                 AND m.fecha > COALESCE(b.desde, '-infinity'::timestamp)
            GROUP BY b.producto_id, b.qty
        )
        UPDATE productos p
        SET stock_facturado = GREATEST(t.valor, 0),
            cantidad_negativos = GREATEST(-t.valor, 0)
        FROM total t
        WHERE t.producto_id = p.id
        """
    )

    # 8. Ahora todo conteo pertenece a un mes. A los conteos sueltos antiguos se les asigna el
    # periodo de su fecha; si dos caen en el mismo mes, se conserva el más reciente.
    op.execute(
        """
        WITH ganadores AS (
            SELECT DISTINCT ON (to_char(fecha, 'YYYY-MM')) id, to_char(fecha, 'YYYY-MM') AS mes
            FROM conteos
            WHERE periodo IS NULL
              AND to_char(fecha, 'YYYY-MM') NOT IN (SELECT periodo FROM conteos WHERE periodo IS NOT NULL)
            ORDER BY to_char(fecha, 'YYYY-MM'), fecha DESC, id DESC
        )
        UPDATE conteos c SET periodo = g.mes FROM ganadores g WHERE g.id = c.id
        """
    )
    op.execute(
        "DELETE FROM conteo_detalles WHERE conteo_id IN (SELECT id FROM conteos WHERE periodo IS NULL)"
    )
    op.execute("DELETE FROM conteos WHERE periodo IS NULL")
    op.alter_column("conteos", "periodo", existing_type=sa.String(7), nullable=False)
    op.drop_column("conteos", "observacion")
    op.create_check_constraint(
        "ck_conteo_detalles_fisico_no_negativo", "conteo_detalles", "cantidad_fisica >= 0"
    )

    # 9. Eliminar el kardex antiguo (ya está copiado en las tablas nuevas).
    op.drop_table("movimientos")
    op.execute("DROP TYPE IF EXISTS tipo_movimiento")


def downgrade() -> None:
    raise NotImplementedError(
        "Esta migración no tiene reversa automática: el kardex antiguo se transformó en facturas, "
        "despachos y ajustes. Restaure desde respaldo si necesita volver atrás."
    )
