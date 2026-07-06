// A6_null_rendering (S-6): a null measure renders as an empty/white cell in
// the heatmap and as an em dash in the table — asserted on rendered output in
// jsdom against the frozen worked8_report golden (cell B×2 is null).
import { describe, expect, it } from "vitest";
import { render, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { HeatmapECharts, TableGrid } from "@icebergsim/pivot";
import { loadCases, loadGolden } from "../setup/cases.js";
import { goldenToGrid } from "../setup/golden-grid.js";

const c = loadCases().cases.find((x) => x.id === "A6_null_rendering");
if (!c) throw new Error("A6_null_rendering missing from cases.yaml");
const grid = goldenToGrid(loadGolden(c.golden as string));

/** ECharts SVG heatmap cells: filled axis-aligned rect paths at positive
 * plot coordinates (visualMap handles use arcs; labels sit at negative x). */
function paintedCellPaths(container: HTMLElement): Element[] {
  return [...container.querySelectorAll("svg path")].filter((p) => {
    const d = p.getAttribute("d") ?? "";
    const fill = p.getAttribute("fill") ?? "";
    return /^M[\d.]+ [\d.]+l[\d.]+ 0l0 [\d.]+/.test(d) && fill.startsWith("rgb(");
  });
}

describe("A6_null_rendering [A]", () => {
  it("table renderer emits an em dash for the null cell", () => {
    const { container } = render(createElement(TableGrid, { grid }));
    const text = container.textContent ?? "";
    expect(text).toContain("—");
    expect(text).not.toMatch(/NaN|undefined/);
  });

  it("heatmap renderer leaves the null cell blank/white", async () => {
    const { container } = render(
      createElement(HeatmapECharts, {
        grid,
        options: { width: 400, height: 300 },
      }),
    );
    // worked8_report has 4 row×col combos for the rate measure; B×2 is null:
    // exactly 3 cells may be painted, the fourth stays background-white.
    await waitFor(() => {
      expect(paintedCellPaths(container).length).toBe(3);
    });
    const background = container.querySelector("svg rect");
    expect(background?.getAttribute("fill")).toBe("#ffffff");
    // component contract mirrors the paint: 3 painted, 1 null omitted
    expect(container.querySelector("[data-heatmap-cells='3']")).not.toBeNull();
    expect(container.querySelector("[data-heatmap-nulls='1']")).not.toBeNull();
  });
});
