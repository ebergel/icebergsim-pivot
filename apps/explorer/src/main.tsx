// App shell (VIEWS 6.4). Phase 5: Explore page; Phase 6 adds Reports,
// Upload, About. No logic beyond wiring.
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { theme } from "@icebergsim/pivot";
import { loadBundledAnc, type LoadedDataset } from "./datasets.js";
import { Explore } from "./pages/Explore.js";

type AppState =
  | { readonly status: "loading" }
  | { readonly status: "error"; readonly message: string }
  | { readonly status: "ready"; readonly data: LoadedDataset };

function App(): React.ReactElement {
  const [state, setState] = useState<AppState>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    loadBundledAnc()
      .then((data) => {
        if (!cancelled) setState({ status: "ready", data });
      })
      .catch((err: unknown) => {
        if (!cancelled) setState({ status: "error", message: String(err) });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div
      style={{
        height: "100vh",
        display: "flex",
        flexDirection: "column",
        fontFamily: "system-ui, sans-serif",
        color: theme.text,
      }}
    >
      <header
        style={{
          padding: "8px 16px",
          borderBottom: `1px solid ${theme.gridLine}`,
          display: "flex",
          alignItems: "baseline",
          gap: 16,
        }}
      >
        <strong>icebergsim-pivot</strong>
        <span style={{ color: theme.muted, fontSize: 13 }}>
          ANC Mozambique demo — 218,277 visits
        </span>
      </header>
      <main style={{ flex: 1, minHeight: 0 }}>
        {state.status === "loading" && (
          <div data-testid="app-loading" style={{ padding: 24, color: theme.muted }}>
            Loading dataset…
          </div>
        )}
        {state.status === "error" && (
          <div role="alert" style={{ padding: 24, color: "#b91c1c" }}>
            {state.message}
          </div>
        )}
        {state.status === "ready" && <Explore data={state.data} />}
      </main>
    </div>
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("missing #root");
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
