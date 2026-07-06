// Phase 0 WASM spike: prove that <perspective-viewer> boots and renders a
// 3-row table under both `vite dev` and `vite build` (BUILD_PLAN Part 5).
//
// Perspective 3.x under a bundler requires explicit WASM initialization: the
// engine ("server"), the JS client bindings, and the viewer UI each ship a
// .wasm binary, imported here as Vite ?url assets and fed to the init APIs.
import perspective from "@finos/perspective";
import perspective_viewer from "@finos/perspective-viewer";
import "@finos/perspective-viewer-datagrid";
import "@finos/perspective-viewer-d3fc";
import "@finos/perspective-viewer/dist/css/themes.css";

import SERVER_WASM_URL from "@finos/perspective/dist/wasm/perspective-server.wasm?url";
import CLIENT_WASM_URL from "@finos/perspective/dist/wasm/perspective-js.wasm?url";
import VIEWER_WASM_URL from "@finos/perspective-viewer/dist/wasm/perspective-viewer.wasm?url";

const SPIKE_ROWS = [
  { name: "Alpha", value: 1, flag: "Yes" },
  { name: "Beta", value: 2, flag: "No" },
  { name: "Gamma", value: 3, flag: "Yes" },
];

async function main(): Promise<void> {
  await Promise.all([
    perspective.init_server(fetch(SERVER_WASM_URL)),
    perspective.init_client(fetch(CLIENT_WASM_URL)),
    perspective_viewer.init_client(fetch(VIEWER_WASM_URL)),
  ]);

  const worker = await perspective.worker();
  const table = await worker.table(SPIKE_ROWS);

  const viewer = document.querySelector("perspective-viewer");
  if (!viewer) throw new Error("spike: <perspective-viewer> element missing");
  await (
    viewer as unknown as { load(t: unknown): Promise<void> }
  ).load(table);

  // Signal for the Playwright smoke test.
  document.body.dataset["spikeLoaded"] = "true";
}

main().catch((err: unknown) => {
  document.body.dataset["spikeError"] = String(err);
  throw err;
});
