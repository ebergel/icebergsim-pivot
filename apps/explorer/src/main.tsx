// App shell (VIEWS 6.4): nav, dataset manager, permalink boot. No logic
// beyond wiring — specs and numbers come from @icebergsim/pivot.
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  permalinkToSpec,
  theme,
  type Dataset,
  type PivotSpec,
} from "@icebergsim/pivot";
import {
  loadBundledAnc,
  registerDataset,
  type LoadedDataset,
} from "./datasets.js";
import { Explore } from "./pages/Explore.js";
import { Reports } from "./pages/Reports.js";
import { Upload } from "./pages/Upload.js";
import { About } from "./pages/About.js";

type Page = "explore" | "reports" | "upload" | "about";

interface PermalinkState {
  readonly spec: PivotSpec;
  readonly datasetHash: string;
  readonly mismatch: boolean;
}

function App(): React.ReactElement {
  const [datasets, setDatasets] = useState<LoadedDataset[]>([]);
  const [activeHash, setActiveHash] = useState<string | null>(null);
  const [page, setPage] = useState<Page>("explore");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [permalink, setPermalink] = useState<PermalinkState | null>(null);
  const [applied, setApplied] = useState<PivotSpec | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadBundledAnc()
      .then((anc) => {
        if (cancelled) return;
        setDatasets([anc]);
        // permalink boot (SPEC 2.9): #s=... carries {spec, datasetHash}
        if (location.hash.startsWith("#s=")) {
          const parsed = permalinkToSpec(location.hash);
          if (parsed.ok) {
            const mismatch = parsed.value.datasetHash !== anc.hash;
            setPermalink({ ...parsed.value, mismatch });
            if (!mismatch) {
              setApplied(parsed.value.spec);
              setPage(parsed.value.spec.track === "report" ? "reports" : "explore");
            }
          }
        }
        document.body.dataset["appReady"] = "true";
      })
      .catch((err: unknown) => setLoadError(String(err)));
    return () => {
      cancelled = true;
    };
  }, []);

  const active =
    datasets.find((d) => d.hash === activeHash) ?? datasets[0];

  const confirmUpload = (dataset: Dataset): void => {
    void registerDataset(dataset).then((loaded) => {
      setDatasets((prev) => [...prev, loaded]);
      setActiveHash(loaded.hash);
      setPage("reports");
    });
  };

  const navButton = (id: Page, label: string): React.ReactElement => (
    <button
      key={id}
      type="button"
      data-testid={`nav-${id}`}
      onClick={() => setPage(id)}
      style={{
        border: "none",
        background: "transparent",
        borderBottom:
          page === id ? `2px solid ${theme.control}` : "2px solid transparent",
        padding: "4px 10px",
        cursor: "pointer",
        fontWeight: page === id ? 600 : 400,
        color: theme.text,
      }}
    >
      {label}
    </button>
  );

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
          padding: "6px 16px",
          borderBottom: `1px solid ${theme.gridLine}`,
          display: "flex",
          alignItems: "center",
          gap: 12,
        }}
      >
        <strong>icebergsim-pivot</strong>
        <nav style={{ display: "flex", gap: 4 }}>
          {navButton("explore", "Explore")}
          {navButton("reports", "Reports")}
          {navButton("upload", "Upload")}
          {navButton("about", "About")}
        </nav>
        <span style={{ flex: 1 }} />
        {datasets.length > 0 && (
          <label style={{ fontSize: 13, color: theme.muted }}>
            Dataset{" "}
            <select
              data-testid="dataset-select"
              value={active?.hash ?? ""}
              onChange={(e) => setActiveHash(e.target.value)}
            >
              {datasets.map((d) => (
                <option key={d.hash} value={d.hash}>
                  {d.dataset.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </header>

      {permalink?.mismatch && (
        <div
          role="alert"
          data-testid="permalink-mismatch"
          style={{
            background: "#fef3c7",
            padding: "8px 16px",
            fontSize: 13,
            display: "flex",
            gap: 12,
            alignItems: "center",
          }}
        >
          This permalink was made for a different dataset (hash{" "}
          <code>{permalink.datasetHash.slice(0, 12)}…</code>). Load that
          dataset first, or apply the view to the current one.
          <button
            type="button"
            data-testid="permalink-apply-anyway"
            onClick={() => {
              setApplied(permalink.spec);
              setPage(permalink.spec.track === "report" ? "reports" : "explore");
              setPermalink(null);
            }}
          >
            Apply anyway
          </button>
          <button type="button" onClick={() => setPermalink(null)}>
            Dismiss
          </button>
        </div>
      )}

      <main style={{ flex: 1, minHeight: 0 }}>
        {loadError && (
          <div role="alert" style={{ padding: 24, color: "#b91c1c" }}>
            {loadError}
          </div>
        )}
        {!loadError && !active && (
          <div data-testid="app-loading" style={{ padding: 24, color: theme.muted }}>
            Loading dataset…
          </div>
        )}
        {active && page === "explore" && (
          <Explore
            key={active.hash}
            data={active}
            initialSpec={applied?.track !== "report" ? applied ?? undefined : undefined}
          />
        )}
        {active && page === "reports" && (
          <Reports
            key={active.hash}
            data={active}
            initialSpec={applied?.track === "report" ? applied : undefined}
          />
        )}
        {active && page === "upload" && <Upload onConfirm={confirmUpload} />}
        {active && page === "about" && <About />}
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
