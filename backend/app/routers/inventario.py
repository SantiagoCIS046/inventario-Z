from datetime import datetime

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import CierreMensual
from app.services.stock import filas_cierre, filas_periodo, limites_periodo, resumen_filas

router = APIRouter(prefix="/api", tags=["conciliación"])


@router.get("/inventario")
def inventario_mensual(mes: str | None = None, db: Session = Depends(get_db)):
    """Tabla de conciliación de un mes (Paso 4).

    Si el mes está cerrado devuelve la fotografía guardada en el cierre; si no, la calcula en vivo.
    """
    periodo = mes or datetime.now().strftime("%Y-%m")
    limites_periodo(periodo)
    cierre = db.scalar(select(CierreMensual).where(CierreMensual.mes_periodo == periodo))
    if cierre is not None:
        filas = filas_cierre(cierre.detalles)
        cerrado = True
        fecha_cierre = cierre.fecha_cierre
    else:
        filas = filas_periodo(db, periodo)
        cerrado = False
        fecha_cierre = None
    filas.sort(key=lambda f: (f["dependencia"], f["nombre"]))
    return {
        "periodo": periodo,
        "cerrado": cerrado,
        "fecha_cierre": fecha_cierre,
        "filas": filas,
        "totales": resumen_filas(filas),
    }
