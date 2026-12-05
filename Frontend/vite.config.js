import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // Chakra UI v1 and its sub-packages must share one copy of Emotion.
  resolve: { dedupe: ["@emotion/react", "@emotion/styled"] },
});
