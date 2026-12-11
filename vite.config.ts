import { defineConfig } from "vite";

export default defineConfig({
  server: { port: 5173 },
  preview: { port: 4173 },
  build: {
    // No public sourcemaps in production: smaller deploys, no source exposure.
    sourcemap: false,
    rollupOptions: {
      output: {
        // Stable vendor chunk: React caches across app-only deployments.
        manualChunks: { react: ["react", "react-dom"] }
      }
    }
  }
});
