/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        fondo: "#F3F4F6",
        cabecera: "#CFE2F3",
        zebra: "#F7FAFD",
        ok: "#E6F4EA",
        "ok-texto": "#137333",
        salida: "#EEF2F6",
        "salida-texto": "#44546A",
        alerta: "#FCE8E6",
        "alerta-texto": "#C5221F",
        azul: "#1F5C99",
      },
    },
  },
  plugins: [],
};
