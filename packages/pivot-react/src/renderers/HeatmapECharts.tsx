// Heatmap renderer (VIEWS 6.3, ECharts SVG): rows = rowPaths, cols =
// colPaths, color = first rate/agg measure. Null cells are OMITTED from the
// series data so the white background shows through (S-6). Color scale fixed
// [0,100] for rates; otherwise data-driven min/max of provided values
// (allowed by P-V1 — no aggregation, just axis scaling).
import type { ReactElement } from "react";
import ReactECharts from "echarts-for-react";
import type { Cell, GridModel } from "@icebergsim/pivot-core";
import { formatCell, formatPath } from "../format.js";
import { theme } from "../theme.js";

export interface HeatmapEChartsProps {
  readonly grid: GridModel;
  readonly options?: Readonly<Record<string, unknown>>;
}

interface HeatCell {
  readonly x: number;
  readonly y: number;
  readonly v: number;
  readonly tooltip: string;
}

function pickColorMeasure(grid: GridModel): number {
  const rate = grid.measures.findIndex(
    (m) => m.kind === "rate" || m.kind === "n_of_N",
  );
  if (rate >= 0) return rate;
  const agg = grid.measures.findIndex((m) => m.kind === "agg");
  return agg >= 0 ? agg : 0;
}

export function HeatmapECharts({
  grid,
  options,
}: HeatmapEChartsProps): ReactElement {
  const colorIdx = pickColorMeasure(grid);
  const colorMeasure = grid.measures[colorIdx];
  const isRate =
    colorMeasure !== undefined &&
    (colorMeasure.kind === "rate" || colorMeasure.kind === "n_of_N");

  // axis labels; a dimensionless side collapses to a single "All" lane
  const rowLabels = grid.rowPaths.length
    ? grid.rowPaths.map(formatPath)
    : ["All"];
  const colLabels = grid.colPaths.length
    ? grid.colPaths.map(formatPath)
    : ["All"];

  const cellAt = (ri: number, ci: number): ReadonlyArray<Cell | null> => {
    if (grid.rowPaths.length && grid.colPaths.length) {
      return grid.cells[ri]?.[ci] ?? [];
    }
    if (grid.rowPaths.length) return grid.totals.row[ri] ?? [];
    if (grid.colPaths.length) return grid.totals.col[ci] ?? [];
    return grid.totals.grand;
  };

  const data: HeatCell[] = [];
  let nullCount = 0;
  for (let ri = 0; ri < rowLabels.length; ri++) {
    for (let ci = 0; ci < colLabels.length; ci++) {
      const cells = cellAt(ri, ci);
      const colorCell = cells[colorIdx];
      const v = colorCell?.v ?? null;
      if (v === null) {
        nullCount++;
        continue; // S-6: blank/white cell
      }
      const tooltip = grid.measures
        .map((m, mi) => `${m.label}: ${formatCell(cells[mi] ?? null, m)}`)
        .join("<br/>");
      data.push({ x: ci, y: ri, v, tooltip });
    }
  }

  const values = data.map((d) => d.v);
  const min = isRate ? 0 : Math.min(...(values.length ? values : [0]));
  const max = isRate ? 100 : Math.max(...(values.length ? values : [1]));

  const width = (options?.["width"] as number | undefined) ?? 640;
  const height = (options?.["height"] as number | undefined) ?? 420;
  const onReady = options?.["onReady"] as ((chart: unknown) => void) | undefined;

  const option = {
    animation: false,
    backgroundColor: theme.background,
    grid: { left: 140, right: 90, top: 40, bottom: 60, containLabel: false },
    xAxis: {
      type: "category",
      data: colLabels,
      splitArea: { show: false },
      axisLabel: { rotate: colLabels.length > 8 ? 45 : 0 },
    },
    yAxis: {
      type: "category",
      data: rowLabels,
      inverse: true,
      splitArea: { show: false },
    },
    visualMap: {
      min,
      max,
      calculable: true,
      orient: "vertical",
      right: 8,
      top: "center",
      inRange: { color: [...theme.heatRamp] },
    },
    tooltip: {
      formatter: (params: { data: { tooltip?: string } }) =>
        params.data.tooltip ?? "",
    },
    series: [
      {
        type: "heatmap",
        data: data.map((d) => ({
          value: [d.x, d.y, d.v],
          tooltip: d.tooltip,
        })),
        itemStyle: { borderColor: theme.background, borderWidth: 1 },
        emphasis: { itemStyle: { shadowBlur: 4 } },
      },
    ],
  };

  return (
    <div
      data-testid="heatmap"
      data-heatmap-cells={data.length}
      data-heatmap-nulls={nullCount}
    >
      <ReactECharts
        option={option}
        opts={{ renderer: "svg", width, height }}
        style={{ width, height }}
        {...(onReady ? { onChartReady: onReady } : {})}
      />
    </div>
  );
}
