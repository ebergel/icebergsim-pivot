# Embedding @icebergsim/pivot in icebergsim-grt

Dropping tabulation/plotting onto GRT's uploaded or simulated datasets is an
import, not an integration project. `examples/minimal-host` is the executable
version of this guide (built against the packaged output and e2e-smoked).

## 1. Install

The host provides React 18, the pinned Perspective packages, and ECharts:

```
npm i @icebergsim/pivot react@^18 react-dom@^18 \
      @finos/perspective@3.8.0 @finos/perspective-viewer@3.8.0 \
      @finos/perspective-viewer-datagrid@3.8.0 @finos/perspective-viewer-d3fc@3.8.0 \
      @finos/perspective-react@3.8.0 echarts echarts-for-react
```

Keep the Perspective version pinned **exactly** — an engine upgrade is a
spec event for the suite (verified goldens are tied to 3.8.0).

## 2. Vite config

Perspective's WASM must not be pre-bundled; its CJS deps must be:

```ts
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
build: { target: "es2022" },
```

## 3. Boot the engine once

```ts
import perspective from "@finos/perspective";
import perspective_viewer from "@finos/perspective-viewer";
import "@finos/perspective-viewer-datagrid";
import "@finos/perspective-viewer-d3fc";
import "@finos/perspective-viewer/dist/css/themes.css";
import SERVER_WASM from "@finos/perspective/dist/wasm/perspective-server.wasm?url";
import CLIENT_WASM from "@finos/perspective/dist/wasm/perspective-js.wasm?url";
import VIEWER_WASM from "@finos/perspective-viewer/dist/wasm/perspective-viewer.wasm?url";

export const engineReady = Promise.all([
  perspective.init_server(fetch(SERVER_WASM)),
  perspective.init_client(fetch(CLIENT_WASM)),
  perspective_viewer.init_client(fetch(VIEWER_WASM)),
]);
```

## 4. The GRT case: simulated matrices → both tracks

```tsx
import { PivotExplorer, PivotView, loadDataset, unwrap } from "@icebergsim/pivot";

// GRT's simulated Y/X matrices, flattened to array-of-objects:
const rows = ys.map((y, i) => ({
  cluster: clusterOf(i),
  arm: armOf(i) === 1 ? "treatment" : "control",
  responded: y === null ? null : y ? "Yes" : "No",  // yes/no ⇒ rate columns
  y,
}));

await engineReady;
const loaded = unwrap(
  await loadDataset({ kind: "json", name: "grt-sim", text: JSON.stringify(rows) }),
);

// Track 1 — free exploration (drag-and-drop, presets, spec round-trip)
<PivotExplorer table={loaded.table} onSpecChange={saveSpec} />

// Track 2 — a locked report view (engine-computed rate heatmap)
<PivotView
  table={loaded.table}
  spec={{
    schema: "ism.pivot.spec/1",
    dataset: loaded.hash,
    groupBy: ["cluster"],
    splitBy: ["arm"],
    measures: [{ kind: "n_of_N", column: "responded" }],
    filters: [],
    track: "report",
    renderer: "table",
  }}
  renderer="table"
  meta={{ datasetHash: loaded.hash, rows: loaded.dataset.rows }}
/>
```

Rules that carry over from the suite: **one `Table` per dataset** (reuse it
across all views — `PivotView` creates and disposes its engine views
internally), and **components never compute** — if GRT needs a number that
isn't in a `GridModel`, it needs a spec change, not a `.reduce()`.

## 5. Sharing & reproducibility

`specToPermalink({ spec, datasetHash })` / `permalinkToSpec` give shareable
URL fragments; `buildManifest` produces the `ism.pivot.manifest/1` record to
attach to any export. Theme tokens (`theme.control` = `#0072B2`,
`theme.treatment` = `#E69F00`) match the suite's Okabe–Ito palette.
