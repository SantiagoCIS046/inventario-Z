from tests.helpers import contar, crear, periodo_actual


def test_nombre_repetido_responde_409(cliente, base):
    respuesta = cliente.post("/api/categorias", json={"nombre": base["categoria"]["nombre"]})
    assert respuesta.status_code == 409


def test_editar_categoria_cambia_el_nombre(cliente, base):
    respuesta = cliente.put(f"/api/categorias/{base['categoria']['id']}", json={"nombre": "Tuberías"})
    assert respuesta.status_code == 200
    assert respuesta.json()["nombre"] == "Tuberías"


def test_no_se_puede_eliminar_categoria_en_uso(cliente, base):
    respuesta = cliente.delete(f"/api/categorias/{base['categoria']['id']}")
    assert respuesta.status_code == 409


def test_se_puede_eliminar_producto_sin_registros(cliente, base):
    otro = crear(
        cliente,
        "/api/productos",
        {
            "nombre": "Temporal",
            "categoria_id": base["categoria"]["id"],
            "unidad": "u",
            "dependencia_id": base["dependencia"]["id"],
        },
    )
    assert cliente.delete(f"/api/productos/{otro['id']}").status_code == 204
    ids = [p["id"] for p in cliente.get("/api/productos").json()]
    assert otro["id"] not in ids


def test_no_se_puede_eliminar_producto_con_conteos(cliente, base):
    contar(cliente, periodo_actual(), base["producto"]["id"], 100)
    respuesta = cliente.delete(f"/api/productos/{base['producto']['id']}")
    assert respuesta.status_code == 409


def test_no_se_puede_eliminar_dependencia_con_productos(cliente, base):
    respuesta = cliente.delete(f"/api/dependencias/{base['dependencia']['id']}")
    assert respuesta.status_code == 409


def test_guardar_precio_dos_veces_actualiza_en_lugar_de_duplicar(cliente, base):
    p, prov = base["producto"]["id"], base["proveedor"]["id"]
    cliente.put("/api/precios", json={"producto_id": p, "proveedor_id": prov, "costo_unitario": 450000})
    precios = [x for x in cliente.get("/api/precios").json() if x["producto_id"] == p]
    assert len(precios) == 1
    assert float(precios[0]["costo_unitario"]) == 450000


def test_el_proveedor_guarda_contrato_y_monto_minimo(cliente, base):
    proveedor = next(
        p for p in cliente.get("/api/proveedores").json() if p["id"] == base["proveedor"]["id"]
    )
    assert proveedor["contrato_ref"] == "CTR-2026-002"
    assert float(proveedor["monto_minimo_pedido"]) == 2_000_000
    assert proveedor["nit"] == "900333444-2"
