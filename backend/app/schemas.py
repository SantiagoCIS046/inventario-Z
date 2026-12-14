from decimal import Decimal

from pydantic import BaseModel, ConfigDict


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


class ProductoOut(ProductoIn):
    model_config = ConfigDict(from_attributes=True)
    id: int
