// The GRT embed case (VIEWS 6.5): simulated data -> array-of-objects ->
// loadDataset -> both tracks. Everything below the boot block is exactly
// what icebergsim-grt would write.
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";

// ---- host responsibility: register the viewer + initialize the WASM ----
import perspective from "@finos/perspective";
import perspective_viewer from "@finos/perspective-viewer";
import "@finos/perspective-viewer-datagrid";
import "@finos/perspective-viewer-d3fc";
import "@finos/perspective-viewer/dist/css/themes.css";
import SERVER_WASM_URL from "@finos/perspective/dist/wasm/perspective-server.wasm?url";
import CLIENT_WASM_URL from "@finos/perspective/dist/wasm/perspective-js.wasm?url";
import VIEWER_WASM_URL from "@finos/perspective-viewer/dist/wasm/perspective-viewer.wasm?url";

// ---- the embedded package (BUILT artifact) ----
import {
  PivotExplorer,
  PivotView,
  loadDataset,
  unwrap,
  type LoadedDataset,
  type PivotSpec,
} from "@icebergsim/pivot";

const engineReady = Promise.all([
  perspective.init_server(fetch(SERVER_WASM_URL)),
  perspective.init_client(fetch(CLIENT_WASM_URL)),
  perspective_viewer.init_client(fetch(VIEWER_WASM_URL)),
]);

// 20 simulated trial rows (what GRT would produce from its Y/X matrices)
const SIM_ROWS = Array.from({ length: 20 }, (_, i) => ({
  site: `S${(i % 4) + 1}`,
  arm: i % 2 === 0 ? "control" : "treatment",
  responded: i % 5 === 0 ? null : i % 3 === 0 ? "Yes" : "No",
  y: Math.round(Math.sin(i + 1) * 500) / 100,
}));

function App(): React.ReactElement {
  const [data, setData] = useState<LoadedDataset | null>(null);

  useEffect(() => {
    void (async () => {
      await engineReady;
      const loaded = unwrap(
        await loadDataset({
          kind: "json",
          name: "sim20",
          text: JSON.stringify(SIM_ROWS),
        }),
      );
      setData(loaded);
      document.body.dataset["hostReady"] = "true";
    })();
  }, []);

  if (!data) return <p style={{ padding: 16 }}>Booting engine…</p>;

  const reportSpec: PivotSpec = {
    schema: "ism.pivot.spec/1",
    dataset: data.hash,
    groupBy: ["site"],
    splitBy: ["arm"],
    measures: [{ kind: "count" }, { kind: "rate", column: "responded" }],
    filters: [],
    track: "report",
    renderer: "table",
  };

  return (
    <StrictMode>
      <div style={{ padding: 16, display: "grid", gap: 16 }}>
        <h1 style={{ fontSize: 18 }}>@icebergsim/pivot embed proof</h1>
        <section>
          <h2 style={{ fontSize: 14 }}>Track 1 — free exploration</h2>
          <PivotExplorer table={data.table} />
        </section>
        <section data-testid="track2">
          <h2 style={{ fontSize: 14 }}>Track 2 — locked report</h2>
          <PivotView
            table={data.table}
            spec={reportSpec}
            renderer="table"
            meta={{ datasetHash: data.hash, rows: data.dataset.rows }}
          />
        </section>
      </div>
    </StrictMode>
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("missing #root");
createRoot(root).render(<App />);
