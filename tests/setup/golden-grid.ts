// Build a GridModel from a frozen golden for component fixture tests
// (Phase 4). Pure re-labelling — no arithmetic on values.
import type { Cell, GridModel } from "@icebergsim/pivot-core";
import type { GoldenGrid } from "./cases.js";

export function goldenToGrid(golden: GoldenGrid): GridModel {
  return {
    schema: "ism.pivot.grid/1",
    rowDims: golden.rowDims,
    colDims: golden.colDims,
    rowPaths: golden.rowPaths,
    colPaths: golden.colPaths,
    measures: golden.measures.map((m) => ({
      id: m.id,
      kind: m.kind as GridModel["measures"][number]["kind"],
      label: m.id,
    })),
    cells: golden.cells as unknown as ReadonlyArray<
      ReadonlyArray<ReadonlyArray<Cell | null>>
    >,
    totals: golden.totals as unknown as GridModel["totals"],
    subtotals: golden.subtotals as unknown as GridModel["subtotals"],
    meta: {
      datasetHash: "golden-fixture",
      specHash: "golden-fixture",
      engine: "@finos/perspective@3.8.0",
      rows: golden.rows,
    },
  };
}
