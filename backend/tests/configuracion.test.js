// Configuración por defecto: sin DATABASE_URL (ni backend/.env), la API debe apuntar a la base
// de Docker en 127.0.0.1:5433, como documenta el README, y no al PostgreSQL de Windows (5432).
import { test } from "node:test";
import assert from "node:assert/strict";

test("sin DATABASE_URL, la API usa la base de Docker en 127.0.0.1:5433", async () => {
  delete process.env.DATABASE_URL;
  const { config } = await import("../src/config.js");
  const url = new URL(config.databaseUrl);
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.port, "5433");
  assert.equal(url.pathname, "/inventario");
});
