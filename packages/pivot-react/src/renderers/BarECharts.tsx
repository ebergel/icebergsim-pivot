// Bar renderer (VIEWS 6.3, ECharts SVG): one series per colPath, x =
// rowPaths; suitable for single-measure comparisons. Consumes GridModel only.
import type { ReactElement } from "react";
import ReactECharts from "echarts-for-react";
import type { Cell, GridModel } from "@icebergsim/pivot-core";
import { formatPath } from "../format.js";
import { theme } from "../theme.js";

export interface BarEChartsProps {
  readonly grid: GridModel;
  readonly options?: Readonly<Record<string, unknown>>;
}

const SERIES_COLORS = [
  theme.control,
  theme.treatment,
  theme.accent,
  "#CC79A7",
  "#56B4E9",
  "#D55E00",
  "#F0E442",
];

export function BarECharts({ grid, options }: BarEChartsProps): ReactElement {
  const measureIdx = 0;
  const rowLabels = grid.rowPaths.length
    ? grid.rowPaths.map(formatPath)
    : ["All"];

  const valueOf = (cells: ReadonlyArray<Cell | null> | undefined) =>
    cells?.[measureIdx]?.v ?? null;

  const series = grid.colPaths.length
    ? grid.colPaths.map((cp, ci) => ({
        name: formatPath(cp),
        type: "bar" as const,
        data: grid.rowPaths.length
          ? grid.rowPaths.map((_, ri) => valueOf(grid.cells[ri]?.[ci]))
          : [valueOf(grid.totals.col[ci])],
        itemStyle: { color: SERIES_COLORS[ci % SERIES_COLORS.length] },
      }))
    : [
        {
          name: grid.measures[measureIdx]?.label ?? "value",
          type: "bar" as const,
          data: grid.rowPaths.length
            ? grid.rowPaths.map((_, ri) => valueOf(grid.totals.row[ri]))
            : [valueOf(grid.totals.grand)],
          itemStyle: { color: SERIES_COLORS[0] },
        },
      ];

  const width = (options?.["width"] as number | undefined) ?? 640;
  const height = (options?.["height"] as number | undefined) ?? 420;
  const onReady = options?.["onReady"] as ((chart: unknown) => void) | undefined;

  const option = {
    animation: false,
    backgroundColor: theme.background,
    legend: grid.colPaths.length ? { top: 4 } : undefined,
    grid: { left: 60, right: 20, top: 40, bottom: 70, containLabel: true },
    xAxis: {
      type: "category",
      data: rowLabels,
      axisLabel: { rotate: rowLabels.length > 8 ? 45 : 0 },
    },
    yAxis: { type: "value" },
    tooltip: {},
    series,
  };

  return (
    <div data-testid="bar-chart">
      <ReactECharts
        option={option}
        opts={{ renderer: "svg", width, height }}
        style={{ width, height }}
        {...(onReady ? { onChartReady: onReady } : {})}
      />
    </div>
  );
}
