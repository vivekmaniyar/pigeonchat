import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  resolve: { dedupe: ["@emotion/react", "@emotion/styled"] },
  // Keep the CRA conventions: REACT_APP_* env vars, port 3000 (matches the
  // backend's default CORS_ORIGIN) and output to build/.
  envPrefix: ["VITE_", "REACT_APP_"],
  server: { port: 3000 },
  preview: { port: 3000 },
  build: { outDir: "build" },
});
