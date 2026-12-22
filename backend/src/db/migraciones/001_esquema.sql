-- Esquema completo del inventario.
-- Es el estado final de las migraciones de Alembic (hasta a7c2d9e1f3b4). Todas las
-- sentencias usan IF NOT EXISTS, así que también sirve para bases ya creadas con Alembic.

CREATE TABLE IF NOT EXISTS dependencias (
    id SERIAL PRIMARY KEY,
    nombre VARCHAR(150) NOT NULL UNIQUE,
    descripcion TEXT
);

CREATE TABLE IF NOT EXISTS cuadrillas (
    id SERIAL PRIMARY KEY,
    nombre VARCHAR(150) NOT NULL UNIQUE,
    dependencia_id INTEGER REFERENCES dependencias(id)
);

CREATE TABLE IF NOT EXISTS categorias (
    id SERIAL PRIMARY KEY,
    nombre VARCHAR(120) NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS proveedores (
    id SERIAL PRIMARY KEY,
    nombre VARCHAR(150) NOT NULL UNIQUE,
    nit VARCHAR(30),
    contacto VARCHAR(150),
    telefono VARCHAR(50),
    contrato_ref VARCHAR(100),
    monto_minimo_pedido NUMERIC(14,2) NOT NULL DEFAULT 0,
    CONSTRAINT ck_proveedores_monto_minimo_no_negativo CHECK (monto_minimo_pedido >= 0)
);

CREATE TABLE IF NOT EXISTS productos (
    id SERIAL PRIMARY KEY,
    nombre VARCHAR(200) NOT NULL,
    categoria_id INTEGER NOT NULL REFERENCES categorias(id),
    unidad VARCHAR(30) NOT NULL DEFAULT 'unidad',
    stock_minimo NUMERIC(14,3) NOT NULL DEFAULT 0,
    despacho_mensual NUMERIC(14,3) NOT NULL DEFAULT 0,
    dependencia_id INTEGER NOT NULL REFERENCES dependencias(id),
    proveedor_id INTEGER REFERENCES proveedores(id),
    stock_facturado NUMERIC(14,3) NOT NULL DEFAULT 0,
    cantidad_negativos NUMERIC(14,3) NOT NULL DEFAULT 0,
    costo_promedio NUMERIC(14,2),
    CONSTRAINT ck_productos_stock_facturado_no_negativo CHECK (stock_facturado >= 0),
    CONSTRAINT ck_productos_cantidad_negativos_no_negativa CHECK (cantidad_negativos >= 0),
    CONSTRAINT ck_productos_stock_minimo_no_negativo CHECK (stock_minimo >= 0),
    CONSTRAINT ck_productos_despacho_mensual_no_negativo CHECK (despacho_mensual >= 0),
    CONSTRAINT ck_productos_costo_no_negativo CHECK (costo_promedio IS NULL OR costo_promedio >= 0)
);
CREATE INDEX IF NOT EXISTS ix_productos_dependencia_id ON productos(dependencia_id);

CREATE TABLE IF NOT EXISTS precios_proveedor (
    id SERIAL PRIMARY KEY,
    producto_id INTEGER NOT NULL REFERENCES productos(id),
    proveedor_id INTEGER NOT NULL REFERENCES proveedores(id),
    costo_unitario NUMERIC(14,2) NOT NULL,
    CONSTRAINT uq_precios_producto_proveedor UNIQUE (producto_id, proveedor_id)
);

CREATE TABLE IF NOT EXISTS pedidos (
    id SERIAL PRIMARY KEY,
    numero_orden VARCHAR(20) UNIQUE,
    proveedor_id INTEGER NOT NULL REFERENCES proveedores(id),
    fecha TIMESTAMP NOT NULL DEFAULT now(),
    estado VARCHAR(30) NOT NULL DEFAULT 'ACUMULANDO'
);

CREATE TABLE IF NOT EXISTS pedido_lineas (
    id SERIAL PRIMARY KEY,
    pedido_id INTEGER NOT NULL REFERENCES pedidos(id),
    producto_id INTEGER NOT NULL REFERENCES productos(id),
    cantidad NUMERIC(14,3) NOT NULL,
    costo_unitario NUMERIC(14,2) NOT NULL,
    CONSTRAINT ck_pedido_lineas_cantidad_positiva CHECK (cantidad > 0)
);

CREATE TABLE IF NOT EXISTS facturas_entrada (
    id SERIAL PRIMARY KEY,
    numero_factura VARCHAR(60) NOT NULL,
    fecha DATE NOT NULL,
    proveedor_id INTEGER NOT NULL REFERENCES proveedores(id),
    dependencia_id INTEGER NOT NULL REFERENCES dependencias(id),
    producto_id INTEGER NOT NULL REFERENCES productos(id),
    pedido_id INTEGER REFERENCES pedidos(id),
    cantidad NUMERIC(14,3) NOT NULL,
    costo_unitario NUMERIC(14,2) NOT NULL,
    negativos_cruzados NUMERIC(14,3) NOT NULL DEFAULT 0,
    registrado TIMESTAMP NOT NULL DEFAULT now(),
    CONSTRAINT uq_facturas_entrada UNIQUE (proveedor_id, numero_factura, producto_id),
    CONSTRAINT ck_facturas_cantidad_positiva CHECK (cantidad > 0),
    CONSTRAINT ck_facturas_costo_no_negativo CHECK (costo_unitario >= 0),
    CONSTRAINT ck_facturas_negativos_cruzados_validos
        CHECK (negativos_cruzados >= 0 AND negativos_cruzados <= cantidad)
);
CREATE INDEX IF NOT EXISTS ix_facturas_entrada_fecha ON facturas_entrada(fecha);
CREATE INDEX IF NOT EXISTS ix_facturas_entrada_producto ON facturas_entrada(producto_id);

CREATE TABLE IF NOT EXISTS facturas_soporte (
    id SERIAL PRIMARY KEY,
    numero_factura VARCHAR(60) NOT NULL,
    proveedor_id INTEGER NOT NULL REFERENCES proveedores(id),
    nombre_archivo VARCHAR(255) NOT NULL,
    tipo_contenido VARCHAR(80) NOT NULL DEFAULT 'application/pdf',
    contenido BYTEA NOT NULL,
    registrado TIMESTAMP NOT NULL DEFAULT now(),
    CONSTRAINT uq_facturas_soporte_factura UNIQUE (proveedor_id, numero_factura)
);

CREATE TABLE IF NOT EXISTS despachos_diarios (
    id SERIAL PRIMARY KEY,
    fecha DATE NOT NULL,
    dependencia_id INTEGER NOT NULL REFERENCES dependencias(id),
    cuadrilla_id INTEGER REFERENCES cuadrillas(id),
    producto_id INTEGER NOT NULL REFERENCES productos(id),
    cantidad NUMERIC(14,3) NOT NULL,
    cantidad_negativa NUMERIC(14,3) NOT NULL DEFAULT 0,
    es_negativo BOOLEAN NOT NULL DEFAULT false,
    costo_unitario NUMERIC(14,2) NOT NULL,
    costo_total NUMERIC(14,2) NOT NULL,
    nota TEXT,
    registrado TIMESTAMP NOT NULL DEFAULT now(),
    CONSTRAINT ck_despachos_cantidad_positiva CHECK (cantidad > 0),
    CONSTRAINT ck_despachos_cantidad_negativa_valida
        CHECK (cantidad_negativa >= 0 AND cantidad_negativa <= cantidad),
    CONSTRAINT ck_despachos_costo_no_negativo CHECK (costo_unitario >= 0)
);
CREATE INDEX IF NOT EXISTS ix_despachos_fecha ON despachos_diarios(fecha);
CREATE INDEX IF NOT EXISTS ix_despachos_dependencia ON despachos_diarios(dependencia_id);
CREATE INDEX IF NOT EXISTS ix_despachos_producto ON despachos_diarios(producto_id);

CREATE TABLE IF NOT EXISTS ajustes (
    id SERIAL PRIMARY KEY,
    fecha DATE NOT NULL,
    producto_id INTEGER NOT NULL REFERENCES productos(id),
    cantidad NUMERIC(14,3) NOT NULL,
    motivo TEXT NOT NULL,
    registrado TIMESTAMP NOT NULL DEFAULT now(),
    CONSTRAINT ck_ajustes_cantidad_no_cero CHECK (cantidad <> 0)
);
CREATE INDEX IF NOT EXISTS ix_ajustes_fecha ON ajustes(fecha);
CREATE INDEX IF NOT EXISTS ix_ajustes_producto ON ajustes(producto_id);

CREATE TABLE IF NOT EXISTS conteos (
    id SERIAL PRIMARY KEY,
    periodo VARCHAR(7) NOT NULL UNIQUE,
    fecha TIMESTAMP NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS conteo_detalles (
    id SERIAL PRIMARY KEY,
    conteo_id INTEGER NOT NULL REFERENCES conteos(id),
    producto_id INTEGER NOT NULL REFERENCES productos(id),
    cantidad_fisica NUMERIC(14,3) NOT NULL,
    CONSTRAINT uq_conteo_detalles UNIQUE (conteo_id, producto_id),
    CONSTRAINT ck_conteo_detalles_fisico_no_negativo CHECK (cantidad_fisica >= 0)
);

CREATE TABLE IF NOT EXISTS cierres_mensuales (
    id SERIAL PRIMARY KEY,
    mes_periodo VARCHAR(7) NOT NULL UNIQUE,
    fecha_cierre TIMESTAMP NOT NULL DEFAULT now(),
    valor_total_bodega NUMERIC(14,2) NOT NULL,
    total_negativos NUMERIC(14,3) NOT NULL,
    valor_negativos NUMERIC(14,2) NOT NULL
);

CREATE TABLE IF NOT EXISTS cierre_detalles (
    id SERIAL PRIMARY KEY,
    cierre_id INTEGER NOT NULL REFERENCES cierres_mensuales(id) ON DELETE CASCADE,
    producto_id INTEGER NOT NULL REFERENCES productos(id),
    nombre VARCHAR(200) NOT NULL,
    categoria VARCHAR(120) NOT NULL,
    dependencia VARCHAR(150) NOT NULL,
    proveedor VARCHAR(150),
    unidad VARCHAR(30) NOT NULL,
    stock_minimo NUMERIC(14,3) NOT NULL,
    saldo_inicial NUMERIC(14,3) NOT NULL,
    recibido NUMERIC(14,3) NOT NULL,
    despachado NUMERIC(14,3) NOT NULL,
    ajuste NUMERIC(14,3) NOT NULL,
    stock_teorico NUMERIC(14,3) NOT NULL,
    cantidad_negativos NUMERIC(14,3) NOT NULL,
    conteo_fisico NUMERIC(14,3) NOT NULL,
    diferencia NUMERIC(14,3) NOT NULL,
    estado VARCHAR(20) NOT NULL,
    costo_unitario NUMERIC(14,2),
    valor NUMERIC(14,2),
    valor_negativos NUMERIC(14,2),
    CONSTRAINT uq_cierre_detalles UNIQUE (cierre_id, producto_id)
);
