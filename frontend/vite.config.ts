import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Same origin in development, so the session cookie works like in production.
    proxy: { "/api": "http://localhost:8000" },
  },
});
