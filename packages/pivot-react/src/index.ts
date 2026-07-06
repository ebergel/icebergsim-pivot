// @icebergsim/pivot — public API surface (VIEWS 6.5).
// Phase 4: Track-2 components are real. Phase 5 (pending): PivotExplorer.
import type { ReactElement } from "react";
import type { PivotSpec } from "@icebergsim/pivot-core";

export * from "@icebergsim/pivot-core";

export { PivotView, type PivotViewProps, type RendererId } from "./PivotView.js";
export {
  HeatmapECharts,
  type HeatmapEChartsProps,
} from "./renderers/HeatmapECharts.js";
export { TableGrid, type TableGridProps } from "./renderers/TableGrid.js";
export { BarECharts, type BarEChartsProps } from "./renderers/BarECharts.js";
export {
  formatCell,
  formatInt,
  formatNumber,
  formatPath,
  formatPathComponent,
  formatRate,
  NULL_GLYPH,
} from "./format.js";
export { theme, type Theme } from "./theme.js";

function notImplemented(name: string): Error {
  return new Error(`NOT_IMPLEMENTED: ${name}`);
}

// ---------------------------------------------------------------- Phase 5

export interface PivotExplorerProps {
  readonly table: object;
  readonly spec?: PivotSpec;
  readonly presets?: ReadonlyArray<{ readonly name: string; readonly spec: PivotSpec }>;
  readonly onSpecChange?: (spec: PivotSpec) => void;
  readonly theme?: string;
}

export function PivotExplorer(_props: PivotExplorerProps): ReactElement {
  throw notImplemented("PivotExplorer");
}
