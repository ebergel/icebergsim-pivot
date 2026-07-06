// <PivotView> (VIEWS 6.3, Track 2): owns the engine-view lifecycle for one
// spec (runSpec creates and disposes engine views per call — B5 guards
// leaks), shapes the GridModel, and hands it to a renderer. Honest states:
// loading / empty / error / null-cell (P-V3).
import { useEffect, useState, type ReactElement } from "react";
import {
  runSpec,
  specHash,
  type EngineTable,
  type GridModel,
  type PivotSpec,
  type StructuredError,
} from "@icebergsim/pivot-core";
import { HeatmapECharts } from "./renderers/HeatmapECharts.js";
import { TableGrid } from "./renderers/TableGrid.js";
import { BarECharts } from "./renderers/BarECharts.js";
import { theme } from "./theme.js";

export type RendererId = "heatmap" | "table" | "bar";

export interface PivotViewProps {
  readonly table: EngineTable;
  readonly spec: PivotSpec;
  readonly renderer: RendererId;
  readonly rendererOptions?: Readonly<Record<string, unknown>>;
  readonly onGrid?: (grid: GridModel) => void;
  /** dataset identity; defaults to spec.dataset (hash-addressed, SPEC 2.2) */
  readonly meta?: { readonly datasetHash: string; readonly rows: number };
}

type ViewState =
  | { readonly status: "loading" }
  | { readonly status: "error"; readonly error: StructuredError }
  | { readonly status: "ready"; readonly grid: GridModel };

function isEmptyGrid(grid: GridModel): boolean {
  const countIdx = grid.measures.findIndex((m) => m.kind === "count");
  if (countIdx >= 0) return grid.totals.grand[countIdx]?.v === 0;
  return (
    grid.rowPaths.length === 0 &&
    grid.colPaths.length === 0 &&
    grid.totals.grand.every((c) => c === null || c.v === null)
  );
}

export function PivotView({
  table,
  spec,
  renderer,
  rendererOptions,
  onGrid,
  meta,
}: PivotViewProps): ReactElement {
  const [state, setState] = useState<ViewState>({ status: "loading" });
  const specKey = specHash(spec);

  useEffect(() => {
    let cancelled = false;
    setState({ status: "loading" });
    void (async () => {
      const resolvedMeta =
        meta ??
        ({
          datasetHash: spec.dataset,
          rows: await (
            table as unknown as { size?: () => Promise<number> }
          ).size?.() ?? 0,
        } as const);
      const result = await runSpec(table, spec, resolvedMeta);
      if (cancelled) return;
      if (result.ok) {
        setState({ status: "ready", grid: result.value });
        onGrid?.(result.value);
      } else {
        setState({ status: "error", error: result.error });
      }
    })();
    return () => {
      cancelled = true;
    };
    // deps use specKey (canonical spec identity) instead of the spec object
  }, [table, specKey, renderer]);

  if (state.status === "loading") {
    return (
      <div data-testid="pivot-loading" style={{ color: theme.muted, padding: 16 }}>
        Computing view…
      </div>
    );
  }
  if (state.status === "error") {
    return (
      <div
        data-testid="pivot-error"
        role="alert"
        style={{ color: "#b91c1c", padding: 16 }}
      >
        <strong>{state.error.code}</strong>: {state.error.message}
      </div>
    );
  }
  if (isEmptyGrid(state.grid)) {
    return (
      <div data-testid="pivot-empty" style={{ color: theme.muted, padding: 16 }}>
        No rows match the current filters.
      </div>
    );
  }

  const grid = state.grid;
  switch (renderer) {
    case "heatmap":
      return <HeatmapECharts grid={grid} {...(rendererOptions ? { options: rendererOptions } : {})} />;
    case "table":
      return <TableGrid grid={grid} {...(rendererOptions ? { options: rendererOptions } : {})} />;
    case "bar":
      return <BarECharts grid={grid} {...(rendererOptions ? { options: rendererOptions } : {})} />;
    default: {
      const exhaustive: never = renderer;
      return <div>{String(exhaustive)}</div>;
    }
  }
}
