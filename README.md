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
- PostgreSQL: localhost:5432 (usuario y base `inventario`)
