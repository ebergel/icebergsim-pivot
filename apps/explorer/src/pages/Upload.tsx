// Upload page (VIEWS 6.4): drag-drop/browse CSV/JSON -> ingestion report
// (types, yesno flags, null counts, warnings, errors with codes) -> confirm.
// Client-side only; nothing leaves the browser.
import { useCallback, useState, type ReactElement } from "react";
import {
  ingest,
  theme,
  type Dataset,
  type StructuredError,
} from "@icebergsim/pivot";

export interface UploadProps {
  readonly onConfirm: (dataset: Dataset) => void;
}

type UploadState =
  | { readonly status: "idle" }
  | { readonly status: "error"; readonly error: StructuredError }
  | { readonly status: "report"; readonly dataset: Dataset };

export function Upload({ onConfirm }: UploadProps): ReactElement {
  const [state, setState] = useState<UploadState>({ status: "idle" });

  const handleFile = useCallback(async (file: File) => {
    const kind = file.name.toLowerCase().endsWith(".json") ? "json" : "csv";
    const text = await file.text();
    const result = ingest({ kind, name: file.name, text });
    setState(
      result.ok
        ? { status: "report", dataset: result.value }
        : { status: "error", error: result.error },
    );
  }, []);

  return (
    <div style={{ padding: 24, overflow: "auto", height: "100%" }}>
      <div
        data-testid="dropzone"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const file = e.dataTransfer.files[0];
          if (file) void handleFile(file);
        }}
        style={{
          border: `2px dashed ${theme.gridLine}`,
          borderRadius: 8,
          padding: 32,
          textAlign: "center",
          color: theme.muted,
        }}
      >
        <p>Drop a CSV or JSON file here, or</p>
        <input
          type="file"
          data-testid="file-input"
          accept=".csv,.json"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleFile(file);
          }}
        />
        <p style={{ fontSize: 12 }}>
          Everything stays in your browser — nothing is uploaded to a server.
        </p>
      </div>

      {state.status === "error" && (
        <div
          role="alert"
          data-testid="upload-error"
          style={{ marginTop: 16, color: "#b91c1c" }}
        >
          <strong>{state.error.code}</strong>: {state.error.message}
        </div>
      )}

      {state.status === "report" && (
        <div data-testid="upload-report" style={{ marginTop: 16 }}>
          <h3>
            {state.dataset.name} — {state.dataset.rows.toLocaleString("en-US")}{" "}
            rows × {state.dataset.columns.length} columns
          </h3>
          {state.dataset.warnings.length > 0 && (
            <ul data-testid="upload-warnings" style={{ color: "#b45309" }}>
              {state.dataset.warnings.map((w) => (
                <li key={w.column}>
                  <code>{w.code}</code> — {w.message}
                </li>
              ))}
            </ul>
          )}
          <table
            style={{ borderCollapse: "collapse", fontSize: 13, marginTop: 8 }}
          >
            <thead>
              <tr>
                {["Column", "Type", "Yes/No", "Nulls"].map((h) => (
                  <th
                    key={h}
                    style={{
                      border: `1px solid ${theme.gridLine}`,
                      padding: "4px 10px",
                      background: theme.totalBackground,
                    }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {state.dataset.columns.map((c) => (
                <tr key={c.name} data-testid={`col-${c.name}`}>
                  <td style={{ border: `1px solid ${theme.gridLine}`, padding: "4px 10px" }}>
                    {c.name}
                  </td>
                  <td style={{ border: `1px solid ${theme.gridLine}`, padding: "4px 10px" }}>
                    {c.type}
                  </td>
                  <td style={{ border: `1px solid ${theme.gridLine}`, padding: "4px 10px", textAlign: "center" }}>
                    {c.yesno ? "yes/no" : ""}
                  </td>
                  <td style={{ border: `1px solid ${theme.gridLine}`, padding: "4px 10px", textAlign: "right" }}>
                    {c.nulls}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <button
            type="button"
            data-testid="confirm-upload"
            onClick={() => onConfirm(state.dataset)}
            style={{
              marginTop: 12,
              padding: "6px 16px",
              background: theme.control,
              color: "#fff",
              border: "none",
              borderRadius: 4,
              cursor: "pointer",
            }}
          >
            Use this dataset
          </button>
        </div>
      )}
    </div>
  );
}
