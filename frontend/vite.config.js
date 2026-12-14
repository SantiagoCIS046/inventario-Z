import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
    watch: {
      // En Windows con Docker, los cambios de archivos no siempre llegan; el sondeo los detecta.
      usePolling: true,
    },
  },
});
