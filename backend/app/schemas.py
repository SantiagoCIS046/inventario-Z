from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict

from app.models import TipoMovimiento


class CategoriaIn(BaseModel):
    nombre: str


class CategoriaOut(CategoriaIn):
    model_config = ConfigDict(from_attributes=True)
    id: int


class ProveedorIn(BaseModel):
    nombre: str
    contacto: str | None = None
    telefono: str | None = None


class ProveedorOut(ProveedorIn):
    model_config = ConfigDict(from_attributes=True)
    id: int


class ProductoIn(BaseModel):
    nombre: str
    categoria_id: int
    unidad: str = "unidad"
    stock_minimo: Decimal = Decimal("0")
    despacho_mensual: Decimal = Decimal("0")
    area_id: int | None = None


class ProductoOut(ProductoIn):
    model_config = ConfigDict(from_attributes=True)
    id: int


class MovimientoIn(BaseModel):
    producto_id: int
    tipo: TipoMovimiento
    cantidad: Decimal
    proveedor_id: int | None = None
    cuadrilla_id: int | None = None
    area_id: int | None = None
    costo_unitario: Decimal | None = None
    observacion: str | None = None


class MovimientoOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    producto_id: int
    tipo: TipoMovimiento
    cantidad: Decimal
    fecha: datetime
    proveedor_id: int | None
    cuadrilla_id: int | None
    area_id: int | None
    costo_unitario: Decimal | None
    observacion: str | None


class ConteoDetalleIn(BaseModel):
    producto_id: int
    cantidad_fisica: Decimal


class ConteoIn(BaseModel):
    observacion: str | None = None
    detalles: list[ConteoDetalleIn]


class PedidoLineaIn(BaseModel):
    producto_id: int
    cantidad: Decimal


class PedidoIn(BaseModel):
    proveedor_id: int
    lineas: list[PedidoLineaIn]


class PrecioIn(BaseModel):
    producto_id: int
    proveedor_id: int
    costo_unitario: Decimal


class PrecioOut(PrecioIn):
    model_config = ConfigDict(from_attributes=True)
    id: int
