// @icebergsim/pivot — public API surface (VIEWS 6.5).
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
export {
  PivotExplorer,
  type PivotExplorerProps,
  type PivotPreset,
} from "./PivotExplorer.js";
export {
  specToViewerConfig,
  viewerConfigToSpec,
  type ViewerConfig,
} from "./viewerConfig.js";
export { loadDataset, type LoadedDataset } from "./loadDataset.js";
export { SpecLegend, type SpecLegendProps } from "./SpecLegend.js";
