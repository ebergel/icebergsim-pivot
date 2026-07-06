// Engine boot: registers <perspective-viewer> (+ plugins) and initializes the
// three WASM binaries (ENGINE_NOTES.md, Phase 0 spike). Import once, await
// `engineReady` before creating tables or rendering viewers.
import perspective from "@finos/perspective";
import perspective_viewer from "@finos/perspective-viewer";
import "@finos/perspective-viewer-datagrid";
import "@finos/perspective-viewer-d3fc";
import "@finos/perspective-viewer/dist/css/themes.css";

import SERVER_WASM_URL from "@finos/perspective/dist/wasm/perspective-server.wasm?url";
import CLIENT_WASM_URL from "@finos/perspective/dist/wasm/perspective-js.wasm?url";
import VIEWER_WASM_URL from "@finos/perspective-viewer/dist/wasm/perspective-viewer.wasm?url";

export const engineReady: Promise<typeof perspective> = (async () => {
  await Promise.all([
    perspective.init_server(fetch(SERVER_WASM_URL)),
    perspective.init_client(fetch(CLIENT_WASM_URL)),
    perspective_viewer.init_client(fetch(VIEWER_WASM_URL)),
  ]);
  return perspective;
})();
