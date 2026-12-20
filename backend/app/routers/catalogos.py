from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Categoria, Dependencia, Producto, Proveedor
from app.schemas import (
    CategoriaIn,
    CategoriaOut,
    ProductoIn,
    ProductoOut,
    ProveedorIn,
    ProveedorOut,
)

router = APIRouter(prefix="/api", tags=["catálogos"])


def validar_producto(db: Session, datos: ProductoIn) -> None:
    if db.get(Categoria, datos.categoria_id) is None:
        raise HTTPException(status_code=400, detail="La categoría no existe")
    if db.get(Dependencia, datos.dependencia_id) is None:
        raise HTTPException(status_code=400, detail="La dependencia no existe")
    if datos.proveedor_id is not None and db.get(Proveedor, datos.proveedor_id) is None:
        raise HTTPException(status_code=400, detail="El proveedor no existe")


@router.get("/categorias", response_model=list[CategoriaOut])
def listar_categorias(db: Session = Depends(get_db)):
    return db.scalars(select(Categoria).order_by(Categoria.nombre)).all()


@router.post("/categorias", response_model=CategoriaOut, status_code=201)
def crear_categoria(data: CategoriaIn, db: Session = Depends(get_db)):
    obj = Categoria(**data.model_dump())
    db.add(obj)
    db.commit()
    db.refresh(obj)
    return obj


@router.get("/proveedores", response_model=list[ProveedorOut])
def listar_proveedores(db: Session = Depends(get_db)):
    return db.scalars(select(Proveedor).order_by(Proveedor.nombre)).all()


@router.post("/proveedores", response_model=ProveedorOut, status_code=201)
def crear_proveedor(data: ProveedorIn, db: Session = Depends(get_db)):
    obj = Proveedor(**data.model_dump())
    db.add(obj)
    db.commit()
    db.refresh(obj)
    return obj


@router.get("/productos", response_model=list[ProductoOut])
def listar_productos(dependencia_id: int | None = None, db: Session = Depends(get_db)):
    consulta = select(Producto).order_by(Producto.nombre)
    if dependencia_id is not None:
        consulta = consulta.where(Producto.dependencia_id == dependencia_id)
    return db.scalars(consulta).all()


@router.post("/productos", response_model=ProductoOut, status_code=201)
def crear_producto(data: ProductoIn, db: Session = Depends(get_db)):
    validar_producto(db, data)
    obj = Producto(**data.model_dump())
    db.add(obj)
    db.commit()
    db.refresh(obj)
    return obj
