from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Cuadrilla, Dependencia, DespachoDiario, Producto
from app.schemas import CuadrillaIn, CuadrillaOut, DependenciaIn, DependenciaOut
from app.services.stock import limites_periodo

router = APIRouter(prefix="/api", tags=["dependencias"])


@router.get("/dependencias", response_model=list[DependenciaOut])
def listar_dependencias(db: Session = Depends(get_db)):
    return db.scalars(select(Dependencia).order_by(Dependencia.nombre)).all()


@router.post("/dependencias", response_model=DependenciaOut, status_code=201)
def crear_dependencia(data: DependenciaIn, db: Session = Depends(get_db)):
    obj = Dependencia(**data.model_dump())
    db.add(obj)
    db.commit()
    db.refresh(obj)
    return obj


@router.get("/dependencias/{dependencia_id}/acumulado")
def acumulado_dependencia(dependencia_id: int, mes: str | None = None, db: Session = Depends(get_db)):
    """Consumo de una dependencia por producto: de todo el histórico o de un mes (AAAA-MM)."""
    dependencia = db.get(Dependencia, dependencia_id)
    if dependencia is None:
        raise HTTPException(status_code=404, detail="La dependencia no existe")
    consulta = (
        select(
            DespachoDiario.producto_id,
            func.sum(DespachoDiario.cantidad),
            func.sum(DespachoDiario.cantidad_negativa),
            func.sum(DespachoDiario.costo_total),
        )
        .where(DespachoDiario.dependencia_id == dependencia_id)
        .group_by(DespachoDiario.producto_id)
    )
    if mes is not None:
        inicio, fin = limites_periodo(mes)
        consulta = consulta.where(DespachoDiario.fecha >= inicio, DespachoDiario.fecha < fin)
    filas = db.execute(consulta).all()
    nombres = {p.id: p.nombre for p in db.scalars(select(Producto)).all()}
    productos = [
        {
            "producto_id": pid,
            "nombre": nombres.get(pid),
            "cantidad": Decimal(cant or 0),
            "cantidad_negativa": Decimal(neg or 0),
            "costo_total": Decimal(costo or 0),
        }
        for pid, cant, neg, costo in filas
    ]
    return {
        "dependencia": dependencia.nombre,
        "productos": productos,
        "costo_total": sum((p["costo_total"] for p in productos), Decimal("0")),
    }


@router.get("/cuadrillas", response_model=list[CuadrillaOut])
def listar_cuadrillas(db: Session = Depends(get_db)):
    return db.scalars(select(Cuadrilla).order_by(Cuadrilla.nombre)).all()


@router.post("/cuadrillas", response_model=CuadrillaOut, status_code=201)
def crear_cuadrilla(data: CuadrillaIn, db: Session = Depends(get_db)):
    if data.dependencia_id is not None and db.get(Dependencia, data.dependencia_id) is None:
        raise HTTPException(status_code=400, detail="La dependencia no existe")
    obj = Cuadrilla(**data.model_dump())
    db.add(obj)
    db.commit()
    db.refresh(obj)
    return obj
