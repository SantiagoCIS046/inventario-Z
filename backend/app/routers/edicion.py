from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Categoria, Cuadrilla, Dependencia, PrecioProveedor, Producto, Proveedor
from app.routers.catalogos import validar_producto
from app.schemas import (
    CategoriaIn,
    CategoriaOut,
    CuadrillaIn,
    CuadrillaOut,
    DependenciaIn,
    DependenciaOut,
    ProductoIn,
    ProductoOut,
    ProveedorIn,
    ProveedorOut,
)

router = APIRouter(prefix="/api", tags=["edición de catálogos"])

MSG_NOMBRE_REPETIDO = "Ya existe un registro con ese nombre"
MSG_EN_USO = (
    "No se puede eliminar: está relacionado con otros registros "
    "(productos, facturas, despachos, pedidos o conteos)"
)


def _obtener(db: Session, modelo, item_id: int, nombre: str):
    obj = db.get(modelo, item_id)
    if obj is None:
        raise HTTPException(status_code=404, detail=f"{nombre} no existe")
    return obj


def _aplicar(obj, datos) -> None:
    for campo, valor in datos.model_dump().items():
        setattr(obj, campo, valor)


def _guardar(db: Session, mensaje: str) -> None:
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail=mensaje)


def _eliminar(db: Session, obj, mensaje: str) -> Response:
    db.delete(obj)
    _guardar(db, mensaje)
    return Response(status_code=204)


# Categorías

@router.put("/categorias/{item_id}", response_model=CategoriaOut)
def editar_categoria(item_id: int, data: CategoriaIn, db: Session = Depends(get_db)):
    obj = _obtener(db, Categoria, item_id, "La categoría")
    _aplicar(obj, data)
    _guardar(db, MSG_NOMBRE_REPETIDO)
    db.refresh(obj)
    return obj


@router.delete("/categorias/{item_id}", status_code=204)
def eliminar_categoria(item_id: int, db: Session = Depends(get_db)):
    obj = _obtener(db, Categoria, item_id, "La categoría")
    return _eliminar(db, obj, MSG_EN_USO)


# Proveedores

@router.put("/proveedores/{item_id}", response_model=ProveedorOut)
def editar_proveedor(item_id: int, data: ProveedorIn, db: Session = Depends(get_db)):
    obj = _obtener(db, Proveedor, item_id, "El proveedor")
    _aplicar(obj, data)
    _guardar(db, MSG_NOMBRE_REPETIDO)
    db.refresh(obj)
    return obj


@router.delete("/proveedores/{item_id}", status_code=204)
def eliminar_proveedor(item_id: int, db: Session = Depends(get_db)):
    obj = _obtener(db, Proveedor, item_id, "El proveedor")
    return _eliminar(db, obj, MSG_EN_USO)


# Productos

@router.put("/productos/{item_id}", response_model=ProductoOut)
def editar_producto(item_id: int, data: ProductoIn, db: Session = Depends(get_db)):
    obj = _obtener(db, Producto, item_id, "El producto")
    validar_producto(db, data)
    if data.dependencia_id != obj.dependencia_id and (obj.stock_facturado != 0 or obj.cantidad_negativos != 0):
        raise HTTPException(
            status_code=409,
            detail="No se puede cambiar la dependencia de un producto con stock o negativos pendientes",
        )
    _aplicar(obj, data)
    _guardar(db, MSG_EN_USO)
    db.refresh(obj)
    return obj


@router.delete("/productos/{item_id}", status_code=204)
def eliminar_producto(item_id: int, db: Session = Depends(get_db)):
    obj = _obtener(db, Producto, item_id, "El producto")
    return _eliminar(db, obj, MSG_EN_USO)


# Precios por proveedor

@router.delete("/precios/{item_id}", status_code=204)
def eliminar_precio(item_id: int, db: Session = Depends(get_db)):
    obj = _obtener(db, PrecioProveedor, item_id, "El precio")
    return _eliminar(db, obj, MSG_EN_USO)


# Dependencias

@router.put("/dependencias/{item_id}", response_model=DependenciaOut)
def editar_dependencia(item_id: int, data: DependenciaIn, db: Session = Depends(get_db)):
    obj = _obtener(db, Dependencia, item_id, "La dependencia")
    _aplicar(obj, data)
    _guardar(db, MSG_NOMBRE_REPETIDO)
    db.refresh(obj)
    return obj


@router.delete("/dependencias/{item_id}", status_code=204)
def eliminar_dependencia(item_id: int, db: Session = Depends(get_db)):
    obj = _obtener(db, Dependencia, item_id, "La dependencia")
    return _eliminar(db, obj, MSG_EN_USO)


# Cuadrillas

@router.put("/cuadrillas/{item_id}", response_model=CuadrillaOut)
def editar_cuadrilla(item_id: int, data: CuadrillaIn, db: Session = Depends(get_db)):
    obj = _obtener(db, Cuadrilla, item_id, "La cuadrilla")
    if data.dependencia_id is not None and db.get(Dependencia, data.dependencia_id) is None:
        raise HTTPException(status_code=400, detail="La dependencia no existe")
    _aplicar(obj, data)
    _guardar(db, MSG_NOMBRE_REPETIDO)
    db.refresh(obj)
    return obj


@router.delete("/cuadrillas/{item_id}", status_code=204)
def eliminar_cuadrilla(item_id: int, db: Session = Depends(get_db)):
    obj = _obtener(db, Cuadrilla, item_id, "La cuadrilla")
    return _eliminar(db, obj, MSG_EN_USO)
