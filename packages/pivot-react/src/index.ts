// @icebergsim/pivot — public API surface (VIEWS 6.5).
// Phase 1: components are stubbed with NOT_IMPLEMENTED so Tier-A component
// cases are red for the right reason. Implemented in Phases 4-5.

import type { ReactElement } from "react";
import type { GridModel, PivotSpec } from "@icebergsim/pivot-core";

export * from "@icebergsim/pivot-core";

function notImplemented(name: string): Error {
  return new Error(`NOT_IMPLEMENTED: ${name}`);
}

// ---------------------------------------------------------------- renderers

export interface RendererProps {
  readonly grid: GridModel;
  readonly options?: Readonly<Record<string, unknown>>;
}

export function HeatmapECharts(_props: RendererProps): ReactElement {
  throw notImplemented("HeatmapECharts");
}

export function TableGrid(_props: RendererProps): ReactElement {
  throw notImplemented("TableGrid");
}

export function BarECharts(_props: RendererProps): ReactElement {
  throw notImplemented("BarECharts");
}

// ---------------------------------------------------------------- components

export interface PivotViewProps {
  readonly table: object;
  readonly spec: PivotSpec;
  readonly renderer: "heatmap" | "table" | "bar";
  readonly rendererOptions?: Readonly<Record<string, unknown>>;
  readonly onGrid?: (grid: GridModel) => void;
}

export function PivotView(_props: PivotViewProps): ReactElement {
  throw notImplemented("PivotView");
}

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
