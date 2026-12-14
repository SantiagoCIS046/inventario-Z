from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Area, Cuadrilla

router = APIRouter(prefix="/api", tags=["áreas y cuadrillas"])


class AreaIn(BaseModel):
    nombre: str


class AreaOut(AreaIn):
    model_config = ConfigDict(from_attributes=True)
    id: int


class CuadrillaIn(BaseModel):
    nombre: str
    area_id: int | None = None


class CuadrillaOut(CuadrillaIn):
    model_config = ConfigDict(from_attributes=True)
    id: int


@router.get("/areas", response_model=list[AreaOut])
def listar_areas(db: Session = Depends(get_db)):
    return db.scalars(select(Area).order_by(Area.nombre)).all()


@router.post("/areas", response_model=AreaOut, status_code=201)
def crear_area(data: AreaIn, db: Session = Depends(get_db)):
    obj = Area(**data.model_dump())
    db.add(obj)
    db.commit()
    db.refresh(obj)
    return obj


@router.get("/cuadrillas", response_model=list[CuadrillaOut])
def listar_cuadrillas(db: Session = Depends(get_db)):
    return db.scalars(select(Cuadrilla).order_by(Cuadrilla.nombre)).all()


@router.post("/cuadrillas", response_model=CuadrillaOut, status_code=201)
def crear_cuadrilla(data: CuadrillaIn, db: Session = Depends(get_db)):
    if data.area_id is not None and db.get(Area, data.area_id) is None:
        raise HTTPException(status_code=400, detail="El área no existe")
    obj = Cuadrilla(**data.model_dump())
    db.add(obj)
    db.commit()
    db.refresh(obj)
    return obj
