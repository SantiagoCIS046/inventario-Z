from datetime import datetime
from decimal import Decimal
from enum import Enum

from sqlalchemy import (
    DateTime,
    Enum as SAEnum,
    ForeignKey,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class TipoMovimiento(str, Enum):
    ENTRADA = "entrada"      # compra / llegada de proveedor
    SALIDA = "salida"        # despacho a cuadrilla o área
    AJUSTE = "ajuste"        # corrección manual


class Categoria(Base):
    __tablename__ = "categorias"

    id: Mapped[int] = mapped_column(primary_key=True)
    nombre: Mapped[str] = mapped_column(String(120), unique=True)

    productos: Mapped[list["Producto"]] = relationship(back_populates="categoria")


class Proveedor(Base):
    __tablename__ = "proveedores"

    id: Mapped[int] = mapped_column(primary_key=True)
    nombre: Mapped[str] = mapped_column(String(150), unique=True)
    contacto: Mapped[str | None] = mapped_column(String(150))
    telefono: Mapped[str | None] = mapped_column(String(50))

    precios: Mapped[list["PrecioProveedor"]] = relationship(back_populates="proveedor")


class Producto(Base):
    __tablename__ = "productos"

    id: Mapped[int] = mapped_column(primary_key=True)
    nombre: Mapped[str] = mapped_column(String(200))
    categoria_id: Mapped[int] = mapped_column(ForeignKey("categorias.id"))
    unidad: Mapped[str] = mapped_column(String(30), default="unidad")
    stock_minimo: Mapped[Decimal] = mapped_column(Numeric(14, 3), default=0)
    despacho_mensual: Mapped[Decimal] = mapped_column(Numeric(14, 3), default=0)
    area_id: Mapped[int | None] = mapped_column(ForeignKey("areas.id"))

    area: Mapped["Area | None"] = relationship()

    categoria: Mapped[Categoria] = relationship(back_populates="productos")
    precios: Mapped[list["PrecioProveedor"]] = relationship(
        back_populates="producto", cascade="all, delete-orphan"
    )


class PrecioProveedor(Base):
    """Costo unitario de un producto según el proveedor que lo suministra."""

    __tablename__ = "precios_proveedor"
    __table_args__ = (UniqueConstraint("producto_id", "proveedor_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    producto_id: Mapped[int] = mapped_column(ForeignKey("productos.id"))
    proveedor_id: Mapped[int] = mapped_column(ForeignKey("proveedores.id"))
    costo_unitario: Mapped[Decimal] = mapped_column(Numeric(14, 2))

    producto: Mapped[Producto] = relationship(back_populates="precios")
    proveedor: Mapped[Proveedor] = relationship(back_populates="precios")


class Area(Base):
    __tablename__ = "areas"

    id: Mapped[int] = mapped_column(primary_key=True)
    nombre: Mapped[str] = mapped_column(String(150), unique=True)


class Cuadrilla(Base):
    __tablename__ = "cuadrillas"

    id: Mapped[int] = mapped_column(primary_key=True)
    nombre: Mapped[str] = mapped_column(String(150), unique=True)
    area_id: Mapped[int | None] = mapped_column(ForeignKey("areas.id"))


class Movimiento(Base):
    """Registro inmutable de entradas, salidas y ajustes. Base del cálculo de stock."""

    __tablename__ = "movimientos"

    id: Mapped[int] = mapped_column(primary_key=True)
    producto_id: Mapped[int] = mapped_column(ForeignKey("productos.id"), index=True)
    tipo: Mapped[TipoMovimiento] = mapped_column(SAEnum(TipoMovimiento, name="tipo_movimiento"))
    cantidad: Mapped[Decimal] = mapped_column(Numeric(14, 3))
    fecha: Mapped[datetime] = mapped_column(DateTime, server_default=func.now(), index=True)
    proveedor_id: Mapped[int | None] = mapped_column(ForeignKey("proveedores.id"))
    cuadrilla_id: Mapped[int | None] = mapped_column(ForeignKey("cuadrillas.id"))
    area_id: Mapped[int | None] = mapped_column(ForeignKey("areas.id"))
    costo_unitario: Mapped[Decimal | None] = mapped_column(Numeric(14, 2))
    observacion: Mapped[str | None] = mapped_column(Text)


class Conteo(Base):
    """Conteo físico mensual de bodega."""

    __tablename__ = "conteos"

    id: Mapped[int] = mapped_column(primary_key=True)
    fecha: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    observacion: Mapped[str | None] = mapped_column(Text)
    # Periodo AAAA-MM. Solo el conteo mensual lo tiene; los conteos sueltos quedan en None.
    periodo: Mapped[str | None] = mapped_column(String(7), unique=True)

    detalles: Mapped[list["ConteoDetalle"]] = relationship(
        back_populates="conteo", cascade="all, delete-orphan"
    )


class ConteoDetalle(Base):
    __tablename__ = "conteo_detalles"
    __table_args__ = (UniqueConstraint("conteo_id", "producto_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    conteo_id: Mapped[int] = mapped_column(ForeignKey("conteos.id"))
    producto_id: Mapped[int] = mapped_column(ForeignKey("productos.id"))
    cantidad_fisica: Mapped[Decimal] = mapped_column(Numeric(14, 3))

    conteo: Mapped[Conteo] = relationship(back_populates="detalles")


class Pedido(Base):
    """Pedido enviado a un proveedor."""

    __tablename__ = "pedidos"

    id: Mapped[int] = mapped_column(primary_key=True)
    proveedor_id: Mapped[int] = mapped_column(ForeignKey("proveedores.id"))
    fecha: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    estado: Mapped[str] = mapped_column(String(30), default="pendiente")

    proveedor: Mapped[Proveedor] = relationship()

    lineas: Mapped[list["PedidoLinea"]] = relationship(
        back_populates="pedido", cascade="all, delete-orphan"
    )


class PedidoLinea(Base):
    __tablename__ = "pedido_lineas"

    id: Mapped[int] = mapped_column(primary_key=True)
    pedido_id: Mapped[int] = mapped_column(ForeignKey("pedidos.id"))
    producto_id: Mapped[int] = mapped_column(ForeignKey("productos.id"))
    cantidad: Mapped[Decimal] = mapped_column(Numeric(14, 3))
    costo_unitario: Mapped[Decimal] = mapped_column(Numeric(14, 2))

    pedido: Mapped[Pedido] = relationship(back_populates="lineas")
    producto: Mapped[Producto] = relationship()
