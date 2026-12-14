# Inventario Acuasan

Sistema de inventario de bodega: proveedores, productos por categoría, movimientos (entradas, despachos a cuadrillas), conteos mensuales y pedidos con costos.

## Stack

- **Backend:** FastAPI + SQLAlchemy (PostgreSQL)
- **Frontend:** React + Vite
- **Base de datos:** PostgreSQL 16 en Docker

## Ejecutar

Requiere Docker Desktop.

```powershell
docker compose up --build
```

- Web: http://localhost:5173
- API y documentación: http://localhost:8000/docs
- PostgreSQL: 127.0.0.1:5433 (usuario y base `inventario`). Se usa el 5433 porque el 5432 lo ocupa un PostgreSQL instalado en Windows.

Los servicios solo escuchan en `127.0.0.1`, así que no son accesibles desde otros equipos de la red.

## Pruebas

Las pruebas usan la base `inventario_test`, separada de tus datos. La primera vez hay que crearla:

```powershell
docker compose exec -T db psql -U inventario -d inventario -c "CREATE DATABASE inventario_test"
```

Luego, con el contenedor de la base en marcha:

```powershell
docker compose run --rm -e TEST_DATABASE_URL=postgresql+psycopg://inventario:inventario@db:5432/inventario_test api sh -c "pip install -q -r requirements-dev.txt && pytest -q"
```

Cubren stock, conteos, pedidos, costos, valorización y reglas de edición de catálogos.

## Migraciones

Al iniciar, el contenedor de la API aplica las migraciones de Alembic. Para un cambio en el modelo:

```powershell
docker compose run --rm api alembic revision --autogenerate -m "descripcion del cambio"
```
