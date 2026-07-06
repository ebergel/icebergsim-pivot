# @icebergsim/pivot

Reusable React pivot components on the FINOS Perspective engine (pinned
`@finos/perspective@3.8.0`). The engine computes; React renders — every
displayed number is an engine aggregate, differentially verified against an
independent pandas oracle in this repo's CI.

## Install / peer requirements

The host app provides React 18 and the pinned Perspective packages, and must
initialize the WASM engine once before using any component:

```ts
import perspective from "@finos/perspective";
import perspective_viewer from "@finos/perspective-viewer";
import "@finos/perspective-viewer-datagrid";
import "@finos/perspective-viewer-d3fc";
import "@finos/perspective-viewer/dist/css/themes.css";
import SERVER_WASM from "@finos/perspective/dist/wasm/perspective-server.wasm?url";
import CLIENT_WASM from "@finos/perspective/dist/wasm/perspective-js.wasm?url";
import VIEWER_WASM from "@finos/perspective-viewer/dist/wasm/perspective-viewer.wasm?url";

await Promise.all([
  perspective.init_server(fetch(SERVER_WASM)),
  perspective.init_client(fetch(CLIENT_WASM)),
  perspective_viewer.init_client(fetch(VIEWER_WASM)),
]);
```

Vite hosts also need the `optimizeDeps` include/exclude split — see
`examples/minimal-host/vite.config.ts`.

## Public API (VIEWS 6.5)

### Data

- **`loadDataset(source, opts?) → Promise<Result<LoadedDataset, StructuredError>>`**
  — ingestion (CSV/JSON text, SPEC 2.1 inference + yes/no detection) → one
  Perspective `Table` with an explicit schema. `LoadedDataset = { dataset,
  hash, table }`.
- **`ingest`, `validateSpec`, `datasetHash`, `specHash`** — the pure
  pivot-core pipeline, re-exported.

### Components

- **`<PivotExplorer table spec? presets? onSpecChange? theme? />`** (Track 1)
  — the full drag-and-drop viewer with preset toolbar; viewer state maps
  bidirectionally to `PivotSpec` (supported subset; extras round-trip in
  `rendererOptions.viewerExtra`).
- **`<PivotView table spec renderer rendererOptions? onGrid? meta? />`**
  (Track 2) — locked report views: `"heatmap"` (nulls render as white cells),
  `"table"` (`n/N (p %)` typesetting, em dashes for nulls), `"bar"`.
  Owns the engine-view lifecycle; views are always disposed.

### Specs, grids, links

- **`PivotSpec`** — the serializable view contract (`ism.pivot.spec/1`);
  measures: `count`, `agg(column, sum|avg|min|max|median|distinct count)`,
  `rate(column)` (% Yes among non-missing), `n_of_N(column)`.
- **`GridModel`** — the versioned engine-output payload every renderer
  consumes (`ism.pivot.grid/1`), incl. row/col paths, totals, subtotals, and
  a reproducibility `meta`.
- **`specToPermalink` / `permalinkToSpec`** — `{spec, datasetHash}` ⇄
  base64url URL fragment. **`buildManifest`** — the `ism.pivot.manifest/1`
  reproducibility record.
- **`specToViewerConfig` / `viewerConfigToSpec`** — Track-1 mapping.
- **`theme`** — Okabe–Ito palette tokens (`control #0072B2`, `treatment
  #E69F00`).

## The GRT embed case

```tsx
const rows = simulate();                       // Y/X matrices → array-of-objects
const loaded = unwrap(await loadDataset({ kind: "json", name: "sim", text: JSON.stringify(rows) }));
<PivotExplorer table={loaded.table} />          // free exploration
<PivotView table={loaded.table} spec={spec} renderer="table"
           meta={{ datasetHash: loaded.hash, rows: loaded.dataset.rows }} />
```

`examples/minimal-host` is the executable version of this snippet, built
against the packaged `dist/` output and e2e-smoked in CI.

## Building the package

`npm run build -w packages/pivot-react` → `dist/index.js` (ES, pivot-core
bundled in; React/ECharts/Perspective external) + `dist/index.d.ts`
(api-extractor rollup, pivot-core types inlined).
