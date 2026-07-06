// A6_null_rendering (S-6): a null measure renders as an empty/white cell in
// the heatmap and as an em dash in the table — asserted on rendered output in
// jsdom against the frozen worked8_report golden (cell B×2 is null).
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { createElement } from "react";
import { HeatmapECharts, TableGrid } from "@icebergsim/pivot";
import { loadCases, loadGolden } from "../setup/cases.js";
import { goldenToGrid } from "../setup/golden-grid.js";

const c = loadCases().cases.find((x) => x.id === "A6_null_rendering");
if (!c) throw new Error("A6_null_rendering missing from cases.yaml");
const grid = goldenToGrid(loadGolden(c.golden as string));

describe("A6_null_rendering [A]", () => {
  it("table renderer emits an em dash for the null cell", () => {
    const { container } = render(createElement(TableGrid, { grid }));
    const text = container.textContent ?? "";
    expect(text).toContain("—");
    expect(text).not.toMatch(/NaN|undefined/);
  });

  it("heatmap renderer leaves the null cell blank/white", () => {
    const { container } = render(
      createElement(HeatmapECharts, {
        grid,
        options: { width: 400, height: 300 },
      }),
    );
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    // The rate measure has 4 row×col combos, one of which (B×2) is null:
    // exactly 3 heatmap cells may be painted; the fourth stays background.
    const painted = container.querySelectorAll("[data-heatmap-cell]");
    expect(painted.length).toBe(3);
    const blanks = container.querySelectorAll("[data-heatmap-null]");
    expect(blanks.length).toBe(1);
  });
});
