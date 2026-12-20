from fastapi import APIRouter, Depends, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import CierreMensual
from app.services.excel import libro_del_periodo
from app.services.operaciones import cerrar_periodo
from app.services.stock import limites_periodo

router = APIRouter(prefix="/api/cierres", tags=["cierres"])

TIPO_EXCEL = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


@router.get("")
def listar_cierres(db: Session = Depends(get_db)):
    cierres = db.scalars(select(CierreMensual).order_by(CierreMensual.mes_periodo.desc())).all()
    return [
        {
            "id": c.id,
            "periodo": c.mes_periodo,
            "fecha_cierre": c.fecha_cierre,
            "valor_total_bodega": c.valor_total_bodega,
            "total_negativos": c.total_negativos,
            "valor_negativos": c.valor_negativos,
        }
        for c in cierres
    ]


@router.get("/{periodo}/excel")
def exportar_excel(periodo: str, db: Session = Depends(get_db)):
    """Descarga el cierre del mes en Excel.

    Si el mes ya se cerró entrega la fotografía guardada; si sigue abierto, el estado al momento.
    """
    limites_periodo(periodo)  # valida el formato AAAA-MM
    contenido = libro_del_periodo(db, periodo)
    return Response(
        content=contenido,
        media_type=TIPO_EXCEL,
        headers={"Content-Disposition": f'attachment; filename="conciliacion-{periodo}.xlsx"'},
    )


@router.post("/{periodo}", status_code=201)
def cerrar(periodo: str, db: Session = Depends(get_db)):
    """Guarda la fotografía oficial del mes. Después no se admiten movimientos con fecha de ese mes."""
    cierre = cerrar_periodo(db, periodo)
    return {"periodo": cierre.mes_periodo, "fecha_cierre": cierre.fecha_cierre, "valor_total_bodega": cierre.valor_total_bodega}
