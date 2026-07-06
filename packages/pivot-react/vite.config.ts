// Library build for @icebergsim/pivot (BUILD_PLAN Phase 7). pivot-core is
// bundled in (it is a private workspace package); React, ECharts, and the
// pinned Perspective packages stay external — the host installs them.
import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Type declarations are produced separately (see the build script):
// tsc emits a d.ts tree into dist/types, then api-extractor rolls it into a
// single dist/index.d.ts with @icebergsim/pivot-core types inlined.
export default defineConfig({
  plugins: [react()],
  build: {
    lib: {
      entry: path.resolve(import.meta.dirname, "src/index.ts"),
      formats: ["es"],
      fileName: "index",
    },
    rollupOptions: {
      external: [
        "react",
        "react-dom",
        "react/jsx-runtime",
        "@finos/perspective",
        "@finos/perspective-viewer",
        "@finos/perspective-viewer-datagrid",
        "@finos/perspective-viewer-d3fc",
        "@finos/perspective-react",
        "echarts",
        "echarts-for-react",
      ],
    },
    sourcemap: true,
  },
});
