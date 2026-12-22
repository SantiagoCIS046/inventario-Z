// Configuración desde variables de entorno (o desde un archivo .env dentro de backend/).

function lista(valor) {
  if (!valor) return [];
  if (valor.trim().startsWith("[")) return JSON.parse(valor);
  return valor.split(",").map((item) => item.trim()).filter(Boolean);
}

export const config = {
  databaseUrl:
    process.env.DATABASE_URL ?? "postgresql://inventario:inventario@localhost:5432/inventario",
  corsOrigins: lista(process.env.CORS_ORIGINS ?? "http://localhost:5173"),
  host: process.env.HOST ?? "127.0.0.1",
  port: Number(process.env.PORT ?? 8000),
};
