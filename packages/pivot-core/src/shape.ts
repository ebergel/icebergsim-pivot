// shapeGrid (SPEC 2.6): reorganizes engine columnar output into a GridModel.
// NO arithmetic on values — mapping, indexing, labeling only. The single
// exception mandated by S-4: an engine null indicator-sum over zero non-null
// rows is the constant n=0 / N=0 (a definition, not a computation).
import type {
  Cell,
  GridMeasure,
  GridModel,
  GridSubtotal,
  Measure,
  PathComponent,
  PivotSpec,
} from "./types.js";
import { ENGINE_VERSION } from "./types.js";

export const ISM_COUNT = "__ism_count__";
export const ISM_ALL = "__ism_all__";

export interface MeasurePlan {
  readonly measure: Measure;
  readonly id: string;
  readonly label: string;
  /** engine alias columns backing this measure */
  readonly aliases: {
    readonly key: "v" | "n" | "N";
    readonly alias: string;
    readonly aggregate: string;
  }[];
}

export type EngineColumns = Readonly<Record<string, ReadonlyArray<unknown>>> & {
  readonly __ROW_PATH__?: ReadonlyArray<ReadonlyArray<unknown>>;
};

export interface ShapeInput {
  readonly spec: PivotSpec;
  readonly plans: ReadonlyArray<MeasurePlan>;
  readonly rowsData: EngineColumns;
  readonly splitData?: EngineColumns | undefined;
  readonly colsData?: EngineColumns | undefined;
  readonly meta: { readonly datasetHash: string; readonly specHash: string; readonly rows: number };
}

/** Engine group label -> canonical path component (SPEC 2.10). */
export function pathLabel(value: unknown): PathComponent {
  if (value === null || value === undefined) return null;
  if (typeof value === "boolean") return value ? "true" : "false";
  return String(value);
}

function pathKeyOf(path: ReadonlyArray<PathComponent>): string {
  return JSON.stringify(path);
}

/** Column-name component for split lookups ("null" for null split values). */
function splitNameComponent(c: PathComponent): string {
  return c === null ? "null" : c;
}

interface IndexedRows {
  readonly byKey: ReadonlyMap<string, number>;
  readonly paths: ReadonlyArray<ReadonlyArray<PathComponent>>;
}

function indexRowPaths(data: EngineColumns): IndexedRows {
  const raw = data.__ROW_PATH__ ?? [];
  const paths = raw.map((p) => p.map(pathLabel));
  const byKey = new Map(paths.map((p, i) => [pathKeyOf(p), i]));
  return { byKey, paths };
}

function cellForPlan(
  plan: MeasurePlan,
  read: (alias: string) => unknown,
  comboIsEmpty: boolean,
): Cell | null {
  if (comboIsEmpty) return null; // engine-absent combination (SPEC 2.10)
  const v = read(
    (plan.aliases.find((a) => a.key === "v") as MeasurePlan["aliases"][number])
      .alias,
  );
  if (plan.measure.kind === "n_of_N") {
    const n = read(
      (plan.aliases.find((a) => a.key === "n") as MeasurePlan["aliases"][number]).alias,
    );
    const N = read(
      (plan.aliases.find((a) => a.key === "N") as MeasurePlan["aliases"][number]).alias,
    );
    return {
      v: (v as number | null) ?? null,
      n: (n as number | null) ?? 0, // S-4: zero non-null rows -> n = 0
      N: (N as number | null) ?? 0, // S-4: zero non-null rows -> N = 0
    };
  }
  // min/max null-guard sentinel: an all-null cell aggregates the ∓inf guard
  // values to ±inf, which is unreachable from finite data — map back to the
  // S-2 all-null result (expressions.ts, ENGINE_NOTES.md).
  if (
    plan.measure.kind === "agg" &&
    typeof v === "number" &&
    !Number.isFinite(v)
  ) {
    return { v: null };
  }
  return { v: (v as number | null) ?? null };
}

export function shapeGrid(input: ShapeInput): GridModel {
  const { spec, plans, rowsData, splitData, colsData } = input;
  const groupDepth = spec.groupBy.length;
  const splitDepth = spec.splitBy.length;

  const rowsIndex = indexRowPaths(rowsData);
  const splitIndex = splitData ? indexRowPaths(splitData) : null;
  const colsIndex = colsData ? indexRowPaths(colsData) : null;

  const rowPaths =
    groupDepth === 0
      ? []
      : rowsIndex.paths.filter((p) => p.length === groupDepth);
  const colPaths =
    splitDepth === 0 || !colsIndex
      ? []
      : colsIndex.paths.filter((p) => p.length === splitDepth);

  const readAt =
    (data: EngineColumns, rowIdx: number) =>
    (column: string): unknown =>
      (data[column] as ReadonlyArray<unknown> | undefined)?.[rowIdx] ?? null;

  const cellsAtRow = (
    data: EngineColumns,
    rowIdx: number,
    columnFor: (alias: string) => string,
  ): (Cell | null)[] => {
    const read = (alias: string) => readAt(data, rowIdx)(columnFor(alias));
    const comboIsEmpty = read(ISM_COUNT) === null;
    return plans.map((plan) => cellForPlan(plan, read, comboIsEmpty));
  };

  const plainColumn = (alias: string): string => alias;
  const splitColumn =
    (colPath: ReadonlyArray<PathComponent>) =>
    (alias: string): string =>
      [...colPath.map(splitNameComponent), alias].join("|");

  // ---- totals from the no-split rows view
  const grandIdx = rowsIndex.byKey.get(pathKeyOf([]));
  const grand =
    grandIdx === undefined
      ? plans.map(() => null)
      : cellsAtRow(rowsData, grandIdx, plainColumn);

  const rowTotals = rowPaths.map((p) => {
    const idx = rowsIndex.byKey.get(pathKeyOf(p));
    return idx === undefined
      ? plans.map(() => null)
      : cellsAtRow(rowsData, idx, plainColumn);
  });

  // ---- cells and column totals from the split view
  const cellsFor = (
    rowPath: ReadonlyArray<PathComponent>,
  ): (Cell | null)[][] => {
    if (!splitIndex || !splitData) return [];
    const idx = splitIndex.byKey.get(pathKeyOf(rowPath));
    return colPaths.map((cp) => {
      if (idx === undefined) return plans.map(() => null);
      return cellsAtRow(splitData, idx, splitColumn(cp));
    });
  };

  const cells = rowPaths.map((p) => cellsFor(p));
  const colTotals = colPaths.map((cp) => {
    if (!splitIndex || !splitData) return plans.map(() => null);
    const idx = splitIndex.byKey.get(pathKeyOf([]));
    return idx === undefined
      ? plans.map(() => null)
      : cellsAtRow(splitData, idx, splitColumn(cp));
  });

  // ---- intermediate row totals (SPEC 2.10 subtotals)
  const subtotals: GridSubtotal[] = [];
  for (let depth = 1; depth < groupDepth; depth++) {
    for (const p of rowsIndex.paths.filter((x) => x.length === depth)) {
      const idx = rowsIndex.byKey.get(pathKeyOf(p)) as number;
      subtotals.push({
        path: p,
        cells: cellsFor(p),
        total: cellsAtRow(rowsData, idx, plainColumn).map((c) => c as Cell),
      });
    }
  }

  const measures: GridMeasure[] = plans.map((p) => ({
    id: p.id,
    kind: p.measure.kind,
    label: p.label,
  }));

  return {
    schema: "ism.pivot.grid/1",
    rowDims: spec.groupBy,
    colDims: spec.splitBy,
    rowPaths,
    colPaths,
    measures,
    cells,
    totals: {
      row: rowTotals.map((cellRow) => cellRow.map((c) => c as Cell)),
      col: colTotals.map((cellRow) => cellRow.map((c) => c as Cell)),
      grand: grand.map((c) => c as Cell),
    },
    subtotals,
    meta: {
      datasetHash: input.meta.datasetHash,
      specHash: input.meta.specHash,
      engine: ENGINE_VERSION,
      rows: input.meta.rows,
    },
  };
}
