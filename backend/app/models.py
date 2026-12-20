"""Modelo de datos según la especificación funcional (Sistema de Conciliación de Inventario).

Principios aplicados:
- Kardex: el stock nunca se escribe a mano; solo cambia por facturas, despachos o ajustes.
- Historial inmutable: facturas, despachos, ajustes y cierres no tienen borrado ni edición.
- Aislamiento por dependencia: cada producto pertenece a una sola dependencia.
- Negativos: material físico sin factura; se guarda aparte de stock_facturado.
- Precisión decimal (Numeric) en cantidades y montos.
"""

from datetime import date, datetime
from decimal import Decimal
from enum import Enum

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base

# Cantidades con 3 decimales y montos COP con 2 decimales.
Cantidad = Numeric(14, 3)
Dinero = Numeric(14, 2)


class EstadoPedido(str, Enum):
    ACUMULANDO = "ACUMULANDO"                    # aún no alcanza el monto mínimo del proveedor
    PENDIENTE = "PENDIENTE"                      # alcanzó el mínimo; lista para emitirse
    VERIFICADO_CONTRATO = "VERIFICADO_CONTRATO"  # mercancía recibida y validada contra contrato
    FACTURADO = "FACTURADO"                      # cerrado con factura del proveedor


class Dependencia(Base):
    """Área o dependencia que consume materiales (Aseo, Dirección Técnica...)."""

    __tablename__ = "dependencias"

    id: Mapped[int] = mapped_column(primary_key=True)
    nombre: Mapped[str] = mapped_column(String(150), unique=True)
    descripcion: Mapped[str | None] = mapped_column(Text)

    cuadrillas: Mapped[list["Cuadrilla"]] = relationship(back_populates="dependencia")


class Cuadrilla(Base):
    """Subequipo de una dependencia que recibe despachos."""

    __tablename__ = "cuadrillas"

    id: Mapped[int] = mapped_column(primary_key=True)
    nombre: Mapped[str] = mapped_column(String(150), unique=True)
    dependencia_id: Mapped[int | None] = mapped_column(ForeignKey("dependencias.id"))

    dependencia: Mapped[Dependencia | None] = relationship(back_populates="cuadrillas")


class Categoria(Base):
    __tablename__ = "categorias"

    id: Mapped[int] = mapped_column(primary_key=True)
    nombre: Mapped[str] = mapped_column(String(120), unique=True)

    productos: Mapped[list["Producto"]] = relationship(back_populates="categoria")


class Proveedor(Base):
    __tablename__ = "proveedores"
    __table_args__ = (
        CheckConstraint("monto_minimo_pedido >= 0", name="ck_proveedores_monto_minimo_no_negativo"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    nombre: Mapped[str] = mapped_column(String(150), unique=True)
    nit: Mapped[str | None] = mapped_column(String(30))
    contacto: Mapped[str | None] = mapped_column(String(150))
    telefono: Mapped[str | None] = mapped_column(String(50))
    contrato_ref: Mapped[str | None] = mapped_column(String(100))
    monto_minimo_pedido: Mapped[Decimal] = mapped_column(Dinero, default=Decimal("0"))

    precios: Mapped[list["PrecioProveedor"]] = relationship(back_populates="proveedor")


class Producto(Base):
    """Material. Pertenece a una sola dependencia y tiene un proveedor principal."""

    __tablename__ = "productos"
    __table_args__ = (
        CheckConstraint("stock_facturado >= 0", name="ck_productos_stock_facturado_no_negativo"),
        CheckConstraint("cantidad_negativos >= 0", name="ck_productos_cantidad_negativos_no_negativa"),
        CheckConstraint("stock_minimo >= 0", name="ck_productos_stock_minimo_no_negativo"),
        CheckConstraint("despacho_mensual >= 0", name="ck_productos_despacho_mensual_no_negativo"),
        CheckConstraint("costo_promedio IS NULL OR costo_promedio >= 0", name="ck_productos_costo_no_negativo"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    nombre: Mapped[str] = mapped_column(String(200))
    categoria_id: Mapped[int] = mapped_column(ForeignKey("categorias.id"))
    unidad: Mapped[str] = mapped_column(String(30), default="unidad")
    stock_minimo: Mapped[Decimal] = mapped_column(Cantidad, default=Decimal("0"))
    despacho_mensual: Mapped[Decimal] = mapped_column(Cantidad, default=Decimal("0"))
    dependencia_id: Mapped[int] = mapped_column(ForeignKey("dependencias.id"), index=True)
    proveedor_id: Mapped[int | None] = mapped_column(ForeignKey("proveedores.id"))
    # Stock facturado disponible. Solo cambia por facturas, despachos y ajustes.
    stock_facturado: Mapped[Decimal] = mapped_column(Cantidad, default=Decimal("0"))
    # Material físicamente despachado pero aún sin factura (ver "Negativos").
    cantidad_negativos: Mapped[Decimal] = mapped_column(Cantidad, default=Decimal("0"))
    # Costo promedio ponderado (CPP) vigente.
    costo_promedio: Mapped[Decimal | None] = mapped_column(Dinero)

    categoria: Mapped[Categoria] = relationship(back_populates="productos")
    dependencia: Mapped[Dependencia] = relationship()
    proveedor: Mapped[Proveedor | None] = relationship()
    precios: Mapped[list["PrecioProveedor"]] = relationship(
        back_populates="producto", cascade="all, delete-orphan"
    )


class PrecioProveedor(Base):
    """Costo unitario pactado (contrato) de un producto con un proveedor."""

    __tablename__ = "precios_proveedor"
    __table_args__ = (UniqueConstraint("producto_id", "proveedor_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    producto_id: Mapped[int] = mapped_column(ForeignKey("productos.id"))
    proveedor_id: Mapped[int] = mapped_column(ForeignKey("proveedores.id"))
    costo_unitario: Mapped[Decimal] = mapped_column(Dinero)

    producto: Mapped[Producto] = relationship(back_populates="precios")
    proveedor: Mapped[Proveedor] = relationship(back_populates="precios")


class Pedido(Base):
    """Orden de pedido a un proveedor (Paso 1)."""

    __tablename__ = "pedidos"

    id: Mapped[int] = mapped_column(primary_key=True)
    numero_orden: Mapped[str | None] = mapped_column(String(20), unique=True)
    proveedor_id: Mapped[int] = mapped_column(ForeignKey("proveedores.id"))
    fecha: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    estado: Mapped[str] = mapped_column(String(30), default=EstadoPedido.ACUMULANDO.value)

    proveedor: Mapped[Proveedor] = relationship()
    lineas: Mapped[list["PedidoLinea"]] = relationship(
        back_populates="pedido", cascade="all, delete-orphan"
    )


class PedidoLinea(Base):
    __tablename__ = "pedido_lineas"
    __table_args__ = (
        CheckConstraint("cantidad > 0", name="ck_pedido_lineas_cantidad_positiva"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    pedido_id: Mapped[int] = mapped_column(ForeignKey("pedidos.id"))
    producto_id: Mapped[int] = mapped_column(ForeignKey("productos.id"))
    cantidad: Mapped[Decimal] = mapped_column(Cantidad)
    costo_unitario: Mapped[Decimal] = mapped_column(Dinero)

    pedido: Mapped[Pedido] = relationship(back_populates="lineas")
    producto: Mapped[Producto] = relationship()


class FacturaEntrada(Base):
    """Línea de una factura del proveedor (Paso 2). Inmutable."""

    __tablename__ = "facturas_entrada"
    __table_args__ = (
        UniqueConstraint("proveedor_id", "numero_factura", "producto_id"),
        CheckConstraint("cantidad > 0", name="ck_facturas_cantidad_positiva"),
        CheckConstraint("costo_unitario >= 0", name="ck_facturas_costo_no_negativo"),
        CheckConstraint(
            "negativos_cruzados >= 0 AND negativos_cruzados <= cantidad",
            name="ck_facturas_negativos_cruzados_validos",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    numero_factura: Mapped[str] = mapped_column(String(60))
    fecha: Mapped[date] = mapped_column(Date, index=True)
    proveedor_id: Mapped[int] = mapped_column(ForeignKey("proveedores.id"))
    dependencia_id: Mapped[int] = mapped_column(ForeignKey("dependencias.id"))
    producto_id: Mapped[int] = mapped_column(ForeignKey("productos.id"), index=True)
    pedido_id: Mapped[int | None] = mapped_column(ForeignKey("pedidos.id"))
    cantidad: Mapped[Decimal] = mapped_column(Cantidad)
    costo_unitario: Mapped[Decimal] = mapped_column(Dinero)
    # Unidades en negativo que esta factura liquidó automáticamente.
    negativos_cruzados: Mapped[Decimal] = mapped_column(Cantidad, default=Decimal("0"))
    registrado: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    producto: Mapped[Producto] = relationship()
    proveedor: Mapped[Proveedor] = relationship()
    dependencia: Mapped[Dependencia] = relationship()


class DespachoDiario(Base):
    """Entrega diaria de bodega a una dependencia (Paso 3). Inmutable."""

    __tablename__ = "despachos_diarios"
    __table_args__ = (
        CheckConstraint("cantidad > 0", name="ck_despachos_cantidad_positiva"),
        CheckConstraint(
            "cantidad_negativa >= 0 AND cantidad_negativa <= cantidad",
            name="ck_despachos_cantidad_negativa_valida",
        ),
        CheckConstraint("costo_unitario >= 0", name="ck_despachos_costo_no_negativo"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    fecha: Mapped[date] = mapped_column(Date, index=True)
    dependencia_id: Mapped[int] = mapped_column(ForeignKey("dependencias.id"), index=True)
    cuadrilla_id: Mapped[int | None] = mapped_column(ForeignKey("cuadrillas.id"))
    producto_id: Mapped[int] = mapped_column(ForeignKey("productos.id"), index=True)
    cantidad: Mapped[Decimal] = mapped_column(Cantidad)
    # Parte del despacho que salió como negativo (sin factura).
    cantidad_negativa: Mapped[Decimal] = mapped_column(Cantidad, default=Decimal("0"))
    es_negativo: Mapped[bool] = mapped_column(Boolean, default=False)
    costo_unitario: Mapped[Decimal] = mapped_column(Dinero)
    costo_total: Mapped[Decimal] = mapped_column(Dinero)
    nota: Mapped[str | None] = mapped_column(Text)
    registrado: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    producto: Mapped[Producto] = relationship()
    dependencia: Mapped[Dependencia] = relationship()
    cuadrilla: Mapped[Cuadrilla | None] = relationship()


class Ajuste(Base):
    """Corrección documentada del stock facturado. Inmutable."""

    __tablename__ = "ajustes"
    __table_args__ = (CheckConstraint("cantidad <> 0", name="ck_ajustes_cantidad_no_cero"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    fecha: Mapped[date] = mapped_column(Date, index=True)
    producto_id: Mapped[int] = mapped_column(ForeignKey("productos.id"), index=True)
    cantidad: Mapped[Decimal] = mapped_column(Cantidad)
    motivo: Mapped[str] = mapped_column(Text)
    registrado: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    producto: Mapped[Producto] = relationship()


class Conteo(Base):
    """Conteo físico de un mes (Paso 4)."""

    __tablename__ = "conteos"

    id: Mapped[int] = mapped_column(primary_key=True)
    periodo: Mapped[str] = mapped_column(String(7), unique=True)  # AAAA-MM
    fecha: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    detalles: Mapped[list["ConteoDetalle"]] = relationship(
        back_populates="conteo", cascade="all, delete-orphan"
    )


class ConteoDetalle(Base):
    __tablename__ = "conteo_detalles"
    __table_args__ = (
        UniqueConstraint("conteo_id", "producto_id"),
        CheckConstraint("cantidad_fisica >= 0", name="ck_conteo_detalles_fisico_no_negativo"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    conteo_id: Mapped[int] = mapped_column(ForeignKey("conteos.id"))
    producto_id: Mapped[int] = mapped_column(ForeignKey("productos.id"))
    cantidad_fisica: Mapped[Decimal] = mapped_column(Cantidad)

    conteo: Mapped[Conteo] = relationship(back_populates="detalles")


class CierreMensual(Base):
    """Fotografía oficial de un periodo. Inmutable una vez creada."""

    __tablename__ = "cierres_mensuales"

    id: Mapped[int] = mapped_column(primary_key=True)
    mes_periodo: Mapped[str] = mapped_column(String(7), unique=True)  # AAAA-MM
    fecha_cierre: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    valor_total_bodega: Mapped[Decimal] = mapped_column(Dinero)
    total_negativos: Mapped[Decimal] = mapped_column(Cantidad)
    valor_negativos: Mapped[Decimal] = mapped_column(Dinero)

    detalles: Mapped[list["CierreDetalle"]] = relationship(
        back_populates="cierre", cascade="all, delete-orphan"
    )


class CierreDetalle(Base):
    """Fila de la tabla de conciliación tal como quedó al cerrar el mes."""

    __tablename__ = "cierre_detalles"
    __table_args__ = (UniqueConstraint("cierre_id", "producto_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    cierre_id: Mapped[int] = mapped_column(ForeignKey("cierres_mensuales.id"))
    producto_id: Mapped[int] = mapped_column(ForeignKey("productos.id"))
    # Datos congelados al cierre, para que el histórico no cambie si el catálogo cambia.
    nombre: Mapped[str] = mapped_column(String(200))
    categoria: Mapped[str] = mapped_column(String(120))
    dependencia: Mapped[str] = mapped_column(String(150))
    proveedor: Mapped[str | None] = mapped_column(String(150))
    unidad: Mapped[str] = mapped_column(String(30))
    stock_minimo: Mapped[Decimal] = mapped_column(Cantidad)
    saldo_inicial: Mapped[Decimal] = mapped_column(Cantidad)
    recibido: Mapped[Decimal] = mapped_column(Cantidad)
    despachado: Mapped[Decimal] = mapped_column(Cantidad)
    ajuste: Mapped[Decimal] = mapped_column(Cantidad)
    stock_teorico: Mapped[Decimal] = mapped_column(Cantidad)
    cantidad_negativos: Mapped[Decimal] = mapped_column(Cantidad)
    conteo_fisico: Mapped[Decimal] = mapped_column(Cantidad)
    diferencia: Mapped[Decimal] = mapped_column(Cantidad)
    estado: Mapped[str] = mapped_column(String(20))
    costo_unitario: Mapped[Decimal | None] = mapped_column(Dinero)
    valor: Mapped[Decimal | None] = mapped_column(Dinero)
    valor_negativos: Mapped[Decimal | None] = mapped_column(Dinero)

    cierre: Mapped[CierreMensual] = relationship(back_populates="detalles")
