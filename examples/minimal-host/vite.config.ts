// The embeddability proof (VIEWS 6.5): this host consumes the BUILT
// @icebergsim/pivot artifact — dist/index.js at runtime (alias below) and
// the api-extractor-rolled dist/index.d.ts for types (tsconfig paths).
// Build the library first: npm run build -w packages/pivot-react.
import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@icebergsim/pivot": path.resolve(
        import.meta.dirname,
        "../../packages/pivot-react/dist/index.js",
      ),
    },
  },
  build: { target: "es2022" },
  optimizeDeps: {
    exclude: [
      "@finos/perspective",
      "@finos/perspective-viewer",
      "@finos/perspective-viewer-datagrid",
      "@finos/perspective-viewer-d3fc",
    ],
    include: [
      "@finos/perspective-viewer-datagrid > chroma-js",
      "@finos/perspective-viewer-d3fc > chroma-js",
      "@finos/perspective-viewer-d3fc > d3-svg-legend",
      "@finos/perspective-viewer-d3fc > gradient-parser",
    ],
  },
});
