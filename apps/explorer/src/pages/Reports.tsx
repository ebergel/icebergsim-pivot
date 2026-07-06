// Reports page (VIEWS 6.4): the ANC report generalized to any loaded
// dataset — pick a yesno outcome, optional visit-style filter; renders
// D2 (% heatmap) / D3 (n/N table) PivotViews. All numbers are engine
// aggregates; this page only builds specs and wires exports.
import { useMemo, useRef, useState, type ReactElement } from "react";
import {
  buildManifest,
  PivotView,
  theme,
  type GridModel,
  type PivotSpec,
} from "@icebergsim/pivot";
import type { LoadedDataset } from "../datasets.js";
import {
  chartToSvg,
  downloadText,
  gridJson,
  gridToCsv,
  permalinkFor,
} from "../exports.js";

export interface ReportsProps {
  readonly data: LoadedDataset;
  readonly initialSpec?: PivotSpec | undefined;
}

const APP_VERSION = "0.1.0";

function lowCardinalityStringColumns(
  data: LoadedDataset,
  max: number,
): string[] {
  return data.dataset.columns
    .filter((c) => c.type === "string" && !c.yesno)
    .filter((c) => {
      const distinct = new Set(c.values.filter((v) => v !== null)).size;
      return distinct >= 1 && distinct <= max;
    })
    .map((c) => c.name);
}

export function Reports({ data, initialSpec }: ReportsProps): ReactElement {
  const yesnoColumns = data.dataset.columns
    .filter((c) => c.yesno)
    .map((c) => c.name);
  const columnNames = data.dataset.columns.map((c) => c.name);

  const defaultRow = columnNames.includes("Clinics") ? "Clinics" : columnNames[0];
  const defaultCols = ["Is Intervention Step", "Steps"].filter((c) =>
    columnNames.includes(c),
  );
  const visitColumn = columnNames.includes("Is First Visit")
    ? "Is First Visit"
    : (lowCardinalityStringColumns(data, 8)[0] ?? null);

  const [outcome, setOutcome] = useState<string>(
    (initialSpec?.measures[0] as { column?: string } | undefined)?.column ??
      yesnoColumns[0] ??
      "",
  );
  const visitValues = useMemo<string[]>(() => {
    if (!visitColumn) return [];
    const col = data.dataset.columns.find((c) => c.name === visitColumn);
    return [
      ...new Set(
        (col?.values ?? []).filter((v): v is string => typeof v === "string"),
      ),
    ].sort();
  }, [data.dataset.columns, visitColumn]);

  // "First (Yes)" is only a sensible default for the ANC visit indicator;
  // generalized datasets start unfiltered
  const [visit, setVisit] = useState<string>(
    !initialSpec && visitColumn === "Is First Visit" ? "Yes" : "all",
  );
  const [mode, setMode] = useState<"heatmap" | "table">(
    initialSpec?.renderer === "table" ? "table" : "heatmap",
  );
  const [grid, setGrid] = useState<GridModel | null>(null);
  const [permalink, setPermalink] = useState<string | null>(null);
  const chartRef = useRef<{ getDataURL(opts?: object): string } | null>(null);

  const manifestFor = (s: PivotSpec) =>
    buildManifest({
      dataset: data.dataset,
      spec: s,
      appVersion: APP_VERSION,
      createdAt: new Date().toISOString(),
    });

  const spec = useMemo<PivotSpec | null>(() => {
    if (!outcome) return null;
    return {
      schema: "ism.pivot.spec/1",
      dataset: data.hash,
      groupBy: defaultRow ? [defaultRow] : [],
      splitBy: defaultCols,
      measures:
        mode === "heatmap"
          ? [{ kind: "rate", column: outcome }]
          : [{ kind: "n_of_N", column: outcome }],
      filters:
        visit !== "all" && visitColumn
          ? [{ column: visitColumn, op: "==", value: visit }]
          : [],
      track: "report",
      renderer: mode,
    };
  }, [outcome, visit, mode, data.hash, defaultRow, defaultCols, visitColumn, initialSpec]);

  if (yesnoColumns.length === 0) {
    return (
      <div style={{ padding: 24, color: theme.muted }}>
        This dataset has no yes/no columns — reports need at least one.
      </div>
    );
  }

  return (
    <div style={{ padding: 16, overflow: "auto", height: "100%" }}>
      <div
        role="toolbar"
        aria-label="Report parameters"
        style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}
      >
        <label>
          Outcome{" "}
          <select
            data-testid="outcome-select"
            value={outcome}
            onChange={(e) => setOutcome(e.target.value)}
          >
            {yesnoColumns.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        {visitColumn && (
          <label>
            {visitColumn}{" "}
            <select
              data-testid="visit-select"
              value={visit}
              onChange={(e) => setVisit(e.target.value)}
            >
              <option value="all">All</option>
              {visitValues.map((v) => (
                <option key={v} value={v}>
                  {visitColumn === "Is First Visit"
                    ? v === "Yes"
                      ? "First (Yes)"
                      : "Follow-up (No)"
                    : v}
                </option>
              ))}
            </select>
          </label>
        )}
        <span role="group" aria-label="Renderer">
          <button
            type="button"
            data-testid="mode-heatmap"
            onClick={() => setMode("heatmap")}
            style={{
              background: mode === "heatmap" ? theme.control : theme.background,
              color: mode === "heatmap" ? "#fff" : theme.text,
              border: `1px solid ${theme.gridLine}`,
              padding: "4px 10px",
            }}
          >
            % heatmap
          </button>
          <button
            type="button"
            data-testid="mode-table"
            onClick={() => setMode("table")}
            style={{
              background: mode === "table" ? theme.control : theme.background,
              color: mode === "table" ? "#fff" : theme.text,
              border: `1px solid ${theme.gridLine}`,
              padding: "4px 10px",
            }}
          >
            n/N table
          </button>
        </span>
        <span role="group" aria-label="Exports">
          <button
            type="button"
            data-testid="export-csv"
            disabled={!grid || !spec}
            onClick={() =>
              grid &&
              spec &&
              downloadText(
                "report.csv",
                gridToCsv(grid, manifestFor(spec)),
                "text/csv",
              )
            }
          >
            CSV
          </button>
          <button
            type="button"
            data-testid="export-json"
            disabled={!grid || !spec}
            onClick={() =>
              grid &&
              spec &&
              downloadText(
                "report.json",
                gridJson(grid, data.dataset, spec, APP_VERSION),
                "application/json",
              )
            }
          >
            JSON
          </button>
          {mode === "heatmap" && (
            <button
              type="button"
              data-testid="export-svg"
              disabled={!spec}
              onClick={() => {
                const chart = chartRef.current;
                if (!chart || !spec) return;
                downloadText(
                  "report.svg",
                  chartToSvg(chart, manifestFor(spec)),
                  "image/svg+xml",
                );
              }}
            >
              SVG
            </button>
          )}
          <button
            type="button"
            data-testid="copy-permalink"
            disabled={!spec}
            {...(permalink ? { "data-permalink": permalink } : {})}
            onClick={() => {
              if (!spec) return;
              const url = permalinkFor(spec, data.hash);
              setPermalink(url);
              void navigator.clipboard?.writeText(url).catch(() => undefined);
            }}
          >
            Permalink
          </button>
        </span>
      </div>
      <div style={{ marginTop: 12 }} data-testid="report-view">
        {spec && (
          <PivotView
            table={data.table}
            spec={spec}
            renderer={mode}
            rendererOptions={{
              width: 900,
              height: 520,
              onReady: (chart: unknown) => {
                chartRef.current = chart as { getDataURL(opts?: object): string };
              },
            }}
            onGrid={setGrid}
            meta={{ datasetHash: data.hash, rows: data.dataset.rows }}
          />
        )}
      </div>
    </div>
  );
}
