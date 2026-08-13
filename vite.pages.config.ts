import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  base: "/JP_EDU/",
  root: "static",
  publicDir: "../public",
  plugins: [react()],
  define: {
    "process.env.NEXT_PUBLIC_NIHONGO_API": JSON.stringify("__JP_N3_BROWSER__"),
  },
  build: {
    outDir: "../dist-pages",
    emptyOutDir: true,
    sourcemap: false,
    target: "es2022",
  },
});
