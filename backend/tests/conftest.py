import os

# Las pruebas usan una base aparte. Se exige que el nombre contenga "_test"
# para no borrar nunca la base de datos real.
_url = os.environ.get(
    "TEST_DATABASE_URL",
    "postgresql+psycopg://inventario:inventario@localhost:5433/inventario_test",
)
assert "_test" in _url, "TEST_DATABASE_URL debe apuntar a una base cuyo nombre contenga _test"
os.environ["DATABASE_URL"] = _url

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import text  # noqa: E402

from app import models  # noqa: E402,F401
from app.database import Base, engine  # noqa: E402
from app.main import app  # noqa: E402
from tests.helpers import crear  # noqa: E402

TABLAS = (
    "cierre_detalles, cierres_mensuales, conteo_detalles, conteos, ajustes, despachos_diarios, "
    "facturas_entrada, pedido_lineas, pedidos, precios_proveedor, productos, cuadrillas, "
    "dependencias, proveedores, categorias"
)


@pytest.fixture(scope="session", autouse=True)
def esquema():
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    yield
    Base.metadata.drop_all(engine)


@pytest.fixture(autouse=True)
def limpiar_datos():
    with engine.begin() as conexion:
        conexion.execute(text(f"TRUNCATE {TABLAS} RESTART IDENTITY CASCADE"))
    yield


@pytest.fixture
def cliente():
    with TestClient(app) as cliente:
        yield cliente


@pytest.fixture
def base(cliente):
    """Escenario mínimo: una dependencia con un producto, su proveedor y el precio pactado.

    Usa el ejemplo de la especificación: 50 potes de pintura por $20.000.000 (= $400.000 c/u).
    """
    dependencia = crear(cliente, "/api/dependencias", {"nombre": "Obra Civil"})
    otra = crear(cliente, "/api/dependencias", {"nombre": "Aseo"})
    categoria = crear(cliente, "/api/categorias", {"nombre": "Pintura"})
    proveedor = crear(
        cliente,
        "/api/proveedores",
        {
            "nombre": "Pinturas Andina",
            "nit": "900333444-2",
            "contrato_ref": "CTR-2026-002",
            "monto_minimo_pedido": 2000000,
        },
    )
    producto = crear(
        cliente,
        "/api/productos",
        {
            "nombre": "Pote de pintura",
            "categoria_id": categoria["id"],
            "unidad": "pote",
            "stock_minimo": 10,
            "despacho_mensual": 20,
            "dependencia_id": dependencia["id"],
            "proveedor_id": proveedor["id"],
        },
    )
    precio = cliente.put(
        "/api/precios",
        json={"producto_id": producto["id"], "proveedor_id": proveedor["id"], "costo_unitario": 400000},
    )
    assert precio.status_code == 200, precio.text
    cuadrilla = crear(
        cliente, "/api/cuadrillas", {"nombre": "Cuadrilla 1", "dependencia_id": dependencia["id"]}
    )
    return {
        "dependencia": dependencia,
        "otra_dependencia": otra,
        "categoria": categoria,
        "proveedor": proveedor,
        "producto": producto,
        "cuadrilla": cuadrilla,
    }
