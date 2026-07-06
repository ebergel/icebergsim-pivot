import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Perspective ships ESM with embedded/self-extracting WASM; esbuild pre-bundling
// breaks its import.meta.url asset references, so the packages are excluded from
// optimizeDeps (the documented integration path for Vite).
export default defineConfig({
  // relative base: the app must serve from a subpath (GitHub Pages)
  base: "./",
  plugins: [react()],
  build: {
    target: "es2022",
    rollupOptions: {
      input: {
        main: path.resolve(import.meta.dirname, "index.html"),
        spike: path.resolve(import.meta.dirname, "spike.html"),
      },
    },
  },
  optimizeDeps: {
    exclude: [
      "@finos/perspective",
      "@finos/perspective-viewer",
      "@finos/perspective-viewer-datagrid",
      "@finos/perspective-viewer-d3fc",
    ],
    // CJS dependencies of the excluded packages still need esbuild's
    // CJS→ESM interop, so they are pre-bundled explicitly.
    include: [
      "@finos/perspective-viewer-datagrid > chroma-js",
      "@finos/perspective-viewer-d3fc > chroma-js",
      "@finos/perspective-viewer-d3fc > d3-svg-legend",
      "@finos/perspective-viewer-d3fc > gradient-parser",
    ],
  },
});
