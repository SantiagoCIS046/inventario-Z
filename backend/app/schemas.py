from datetime import date
from decimal import Decimal
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, PlainSerializer

# Los cálculos y la base usan Decimal; al salir en JSON se envían como número, no como
# texto, para que toda la API sea uniforme (los endpoints sin response_model ya lo hacen).
Dec = Annotated[Decimal, PlainSerializer(float, return_type=float, when_used="json")]


class CategoriaIn(BaseModel):
    nombre: str


class CategoriaOut(CategoriaIn):
    model_config = ConfigDict(from_attributes=True)
    id: int


class DependenciaIn(BaseModel):
    nombre: str
    descripcion: str | None = None


class DependenciaOut(DependenciaIn):
    model_config = ConfigDict(from_attributes=True)
    id: int


class CuadrillaIn(BaseModel):
    nombre: str
    dependencia_id: int | None = None


class CuadrillaOut(CuadrillaIn):
    model_config = ConfigDict(from_attributes=True)
    id: int


class ProveedorIn(BaseModel):
    nombre: str
    nit: str | None = None
    contacto: str | None = None
    telefono: str | None = None
    contrato_ref: str | None = None
    monto_minimo_pedido: Dec = Field(default=Decimal("0"), ge=0)


class ProveedorOut(ProveedorIn):
    model_config = ConfigDict(from_attributes=True)
    id: int


class ProductoIn(BaseModel):
    nombre: str
    categoria_id: int
    unidad: str = "unidad"
    stock_minimo: Dec = Field(default=Decimal("0"), ge=0)
    despacho_mensual: Dec = Field(default=Decimal("0"), ge=0)
    dependencia_id: int
    proveedor_id: int | None = None


class ProductoOut(ProductoIn):
    model_config = ConfigDict(from_attributes=True)
    id: int
    stock_facturado: Dec
    cantidad_negativos: Dec
    costo_promedio: Dec | None


class PrecioIn(BaseModel):
    producto_id: int
    proveedor_id: int
    costo_unitario: Dec = Field(ge=0)


class PrecioOut(PrecioIn):
    model_config = ConfigDict(from_attributes=True)
    id: int


class FacturaLineaIn(BaseModel):
    producto_id: int
    dependencia_id: int
    cantidad: Decimal = Field(gt=0)
    costo_unitario: Dec = Field(ge=0)


class FacturaIn(BaseModel):
    numero_factura: str = Field(min_length=1, max_length=60)
    proveedor_id: int
    fecha: date | None = None
    pedido_id: int | None = None
    lineas: list[FacturaLineaIn]


class DespachoIn(BaseModel):
    dependencia_id: int
    producto_id: int
    cantidad: Decimal = Field(gt=0)
    fecha: date | None = None
    cuadrilla_id: int | None = None
    # Si la cantidad supera el stock facturado, solo se acepta marcando el faltante como negativo.
    confirmar_negativo: bool = False
    nota: str | None = None


class AjusteIn(BaseModel):
    producto_id: int
    cantidad: Decimal
    fecha: date | None = None
    motivo: str = Field(min_length=3)


class ConteoMensualIn(BaseModel):
    cantidad_fisica: Decimal = Field(ge=0)


class PedidoLineaIn(BaseModel):
    producto_id: int
    cantidad: Decimal = Field(gt=0)


class PedidoIn(BaseModel):
    proveedor_id: int
    lineas: list[PedidoLineaIn]
