// Phase 4 component fixture tests (jsdom, golden GridModels): renderers
// consume frozen grids and typeset engine numbers — computing nothing.
import { describe, expect, it } from "vitest";
import { render, waitFor } from "@testing-library/react";
import { createElement } from "react";
import {
  BarECharts,
  PivotView,
  TableGrid,
  formatCell,
  type EngineTable,
  type GridModel,
  type PivotSpec,
} from "@icebergsim/pivot";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadGolden, toPivotSpec, loadCases } from "../setup/cases.js";
import { goldenToGrid } from "../setup/golden-grid.js";

const worked8 = goldenToGrid(loadGolden("worked8_report.json"));
const worked12 = goldenToGrid(loadGolden("worked12_a2.json"));

describe("TableGrid (golden fixtures)", () => {
  it("renders worked12 with subtotal rows, totals, and formatted numbers", () => {
    const { container, getAllByTestId } = render(
      createElement(TableGrid, { grid: worked12 }),
    );
    expect(getAllByTestId("grid-row").length).toBe(4); // N/A N/C S/B S/D
    expect(getAllByTestId("grid-subtotal").length).toBe(2); // N, S
    expect(getAllByTestId("grid-grand").length).toBe(1);
    const text = container.textContent ?? "";
    expect(text).toContain("2.75"); // avg(visits) row total N/A
    expect(text).toContain("57"); // grand sum
    expect(text).not.toMatch(/NaN|undefined|null/);
  });

  it("typesets n_of_N as three engine numbers", () => {
    const { container } = render(createElement(TableGrid, { grid: worked8 }));
    expect(container.textContent).toContain("1/2 (50.0 %)"); // A×1
    expect(container.textContent).toContain("0/0 (— %)"); // B×2 null cell
  });

  it("formatCell rules: ints with separators, rates to 1 decimal", () => {
    expect(
      formatCell({ v: 1234567 }, { id: "count", kind: "count", label: "Count" }),
    ).toBe("1,234,567");
    expect(
      formatCell({ v: 100 / 3 }, { id: "rate:x", kind: "rate", label: "r" }),
    ).toBe("33.3");
    expect(
      formatCell(null, { id: "sum:x", kind: "agg", label: "s" }),
    ).toBe("—");
  });
});

describe("BarECharts (golden fixtures)", () => {
  it("renders one series per colPath as SVG bars", async () => {
    const { container } = render(
      createElement(BarECharts, {
        grid: worked8,
        options: { width: 400, height: 300 },
      }),
    );
    await waitFor(() => {
      const bars = [...container.querySelectorAll("svg path")].filter((p) => {
        const d = p.getAttribute("d") ?? "";
        const fill = p.getAttribute("fill") ?? "";
        return (
          /^M[\d.]+ [\d.]+l[\d.]+ 0l0 -?[\d.]+/.test(d) &&
          fill.startsWith("#") // series colors; legend swatches use arcs
        );
      });
      // 2 rowPaths × 2 colPaths, no null counts -> 4 bars
      expect(bars.length).toBe(4);
    });
  });
});

describe("PivotView (recorded real-engine outputs)", () => {
  // The Node engine cannot boot under jsdom (ENGINE_NOTES.md); PivotView's
  // lifecycle is tested against byte-for-byte recorded outputs of the pinned
  // engine (tests/tools/record-pivotview-replay.ts regenerates).
  const replay = JSON.parse(
    readFileSync(
      path.join(
        path.dirname(fileURLToPath(import.meta.url)),
        "fixtures/worked8-replay.json",
      ),
      "utf-8",
    ),
  ) as Record<string, Record<string, unknown[]>>;

  const replayTable: EngineTable = {
    schema: () =>
      Promise.resolve(replay["__schema__"] as unknown as Record<string, string>),
    view: (config?: object) => {
      const key = JSON.stringify(config);
      const data = replay[key];
      if (!data) {
        return Promise.reject(
          new Error(`no recorded output for view config (re-record): ${key}`),
        );
      }
      return Promise.resolve({
        to_columns: () => Promise.resolve(data),
        delete: () => Promise.resolve(),
      });
    },
  };

  const doc = loadCases();
  const a1 = doc.cases.find((x) => x.id === "A1_worked8_report");
  const spec = toPivotSpec(
    (a1 as NonNullable<typeof a1>).spec as NonNullable<
      NonNullable<typeof a1>["spec"]
    >,
    "worked8",
  );
  const meta = { datasetHash: "worked8", rows: 8 };

  it("computes and renders a grid; emits onGrid", async () => {
    let seen: GridModel | null = null;
    const { findByTestId } = render(
      createElement(PivotView, {
        table: replayTable,
        spec,
        renderer: "table",
        onGrid: (g: GridModel) => {
          seen = g;
        },
        meta,
      }),
    );
    await findByTestId("table-grid");
    expect(seen).not.toBeNull();
    const grid = seen as unknown as GridModel;
    expect(grid.meta.engine).toBe("@finos/perspective@3.8.0");
    expect(grid.totals.grand[0]?.v).toBe(7); // filtered count from A1
  });

  it("surfaces engine failures as the error state (P-V3)", async () => {
    const deadTable = { __wbg_ptr: 0 } as unknown as EngineTable;
    const { findByTestId } = render(
      createElement(PivotView, {
        table: deadTable,
        spec,
        renderer: "table",
        meta,
      }),
    );
    const alert = await findByTestId("pivot-error");
    expect(alert.textContent).toContain("E_ENGINE");
  });

  it("shows the empty state when filters match nothing", async () => {
    const emptySpec: PivotSpec = {
      ...spec,
      filters: [{ column: "clinic", op: "==", value: "ZZZ" }],
    };
    const { findByTestId } = render(
      createElement(PivotView, {
        table: replayTable,
        spec: emptySpec,
        renderer: "table",
        meta,
      }),
    );
    await findByTestId("pivot-empty");
  });
});
