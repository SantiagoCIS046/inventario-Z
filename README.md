# Inventario Acuasan

Sistema de gestión y conciliación de inventario de bodega para un solo operador de almacén.
Sigue los cuatro pasos del ciclo físico, cada uno con su pantalla:

1. **Pedidos y acumulación** — órdenes a proveedores con estados
   `ACUMULANDO → PENDIENTE → VERIFICADO_CONTRATO → FACTURADO`, y la bolsa de acumulación que
   agrupa por proveedor los productos bajo mínimo y las unidades en negativo frente a su monto
   mínimo de facturación.
2. **Facturas y entradas** — al registrar la factura, el sistema liquida primero los negativos
   pendientes del producto y solo el remanente entra al stock facturado, recalculando el costo
   promedio ponderado.
3. **Despacho diario** — entrega a una dependencia. El catálogo se filtra a los insumos de esa
   dependencia. Si la cantidad supera el stock facturado, solo continúa si el operador confirma
   que el material existe físicamente sin factura; esa diferencia queda como *negativo*.
4. **Conciliación mensual** — tabla tipo hoja de cálculo con el conteo físico editable, el
   semáforo de estados y el cierre del mes, que congela el periodo.

## Conceptos clave

- **Kardex.** El stock nunca se escribe a mano: cambia solo por facturas, despachos y ajustes.
- **Negativo.** Material que está físicamente en bodega pero que el proveedor aún no factura
  (espera acumular un pedido mayor). Se cuenta aparte, en `cantidad_negativos`, para que no
  contamine el inventario facturado.
- **Aislamiento por dependencia.** Cada producto pertenece a una sola dependencia; no puede
  facturarse ni despacharse por otra. Se valida en el servidor y con llaves en la base.
- **Historial inmutable.** Facturas, despachos, ajustes y cierres no se editan ni se borran;
  toda corrección es un ajuste documentado.

### Fórmulas

```
Stock teórico = Saldo inicial + Entradas facturadas - Salidas diarias + Ajustes
Diferencia    = Conteo físico - Stock teórico
Valor bodega  = Conteo físico x Costo unitario
CPP           = (Valor actual + Valor factura) / (Unid. actuales + Unid. factura)
```

### Semáforo de la tabla

| Condición | Estado | Significado |
|---|---|---|
| Negativos > 0 | NEGATIVO (SIN FACT.) | Material sin factura; se acumula para el pedido mayor |
| Físico = Teórico | OK | Cuadrado |
| Físico < Teórico | SALIDA / FALTANTE | Consumo no registrado; tono neutro, sin alerta |
| Físico > Teórico | SOBRANTE (ALERTA) | Única alerta roja: error de factura, de conteo o material sin facturar |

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

Las 51 pruebas cubren, regla por regla, lo que define la especificación: ciclo de los negativos
(incluido el ejemplo de 15 unidades cruzadas contra una factura de 50), aislamiento por
dependencia, fórmulas de conciliación y semáforo, costo promedio ponderado, estados del pedido
con su monto mínimo, cierre mensual inmutable y atomicidad de las transacciones.

## Migraciones

Al iniciar, el contenedor de la API aplica las migraciones de Alembic. Para un cambio en el modelo:

```powershell
docker compose run --rm api alembic revision --autogenerate -m "descripcion del cambio"
```
