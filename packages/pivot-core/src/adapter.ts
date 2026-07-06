// Engine adapter (SPEC 2.6): PivotSpec -> Perspective view configs -> views
// -> shapeGrid -> GridModel. All aggregation happens in the engine; engine
// failures cross the boundary as Err(E_ENGINE).
import { err, ok, type Result } from "./result.js";
import { structuredError, type StructuredError } from "./errors.js";
import {
  aliasExpression,
  maxGuardExpression,
  medianCastExpression,
  minGuardExpression,
  ONE_EXPRESSION,
  notNull01Expression,
  rate100Expression,
  yes01Expression,
} from "./expressions.js";
import { specHash } from "./hash.js";
import {
  ISM_ALL,
  ISM_COUNT,
  shapeGrid,
  type EngineColumns,
  type MeasurePlan,
} from "./shape.js";
import type { ColumnType, Dataset, GridModel, Measure, PivotSpec } from "./types.js";

// ---------------------------------------------------------------- engine io

export interface EngineView {
  readonly to_columns: () => Promise<Record<string, unknown[]>>;
  readonly delete: () => Promise<void>;
}

export interface EngineTable {
  readonly view: (config?: object) => Promise<EngineView>;
  readonly schema: () => Promise<Record<string, string>>;
}

const ENGINE_TYPE: Readonly<Record<ColumnType, string>> = {
  integer: "integer",
  float: "float",
  boolean: "boolean",
  date: "date",
  datetime: "datetime",
  string: "string",
};

/**
 * Dataset -> engine-ready columnar payload with an explicit schema
 * (SPEC 2.1: the engine's own inference is never used).
 */
export function toEngineColumns(dataset: Dataset): {
  readonly schema: Readonly<Record<string, string>>;
  readonly columns: Readonly<Record<string, ReadonlyArray<unknown>>>;
} {
  const schema: Record<string, string> = {};
  const columns: Record<string, ReadonlyArray<unknown>> = {};
  for (const col of dataset.columns) {
    schema[col.name] = ENGINE_TYPE[col.type];
    columns[col.name] = col.values;
  }
  return { schema, columns };
}

// ------------------------------------------------------------ measure plans

function measureId(m: Measure): string {
  switch (m.kind) {
    case "count":
      return "count";
    case "agg":
      return `${m.agg}:${m.column}`;
    case "rate":
      return `rate:${m.column}`;
    case "n_of_N":
      return `n_of_N:${m.column}`;
    default: {
      const exhaustive: never = m;
      throw new Error(`unreachable measure ${String(exhaustive)}`);
    }
  }
}

function measureLabel(m: Measure): string {
  switch (m.kind) {
    case "count":
      return "Count";
    case "agg":
      return `${m.agg}(${m.column})`;
    case "rate":
      return `% Yes — ${m.column}`;
    case "n_of_N":
      return `n/N (p %) — ${m.column}`;
    default: {
      const exhaustive: never = m;
      throw new Error(`unreachable measure ${String(exhaustive)}`);
    }
  }
}

interface MedianPlan {
  readonly alias: string;
  readonly column: string;
}

interface EnginePlan {
  readonly plans: ReadonlyArray<MeasurePlan>;
  readonly expressions: Readonly<Record<string, string>>;
  readonly aggregates: Readonly<Record<string, string>>;
  readonly columns: ReadonlyArray<string>;
  /** median measures live in their own is-not-null views (SPEC 2.10) */
  readonly medians: ReadonlyArray<MedianPlan>;
}

function planMeasures(spec: PivotSpec): EnginePlan {
  const expressions: Record<string, string> = { [ISM_COUNT]: ONE_EXPRESSION };
  const aggregates: Record<string, string> = { [ISM_COUNT]: "count" };
  const medians: MedianPlan[] = [];
  const plans: MeasurePlan[] = spec.measures.map((measure, i) => {
    const id = measureId(measure);
    const label = measureLabel(measure);
    switch (measure.kind) {
      case "count":
        return {
          measure,
          id,
          label,
          aliases: [{ key: "v", alias: ISM_COUNT, aggregate: "count" }],
        };
      case "agg": {
        const alias = `__ism_m${i}__`;
        if (measure.agg === "median") {
          // engine median counts nulls toward the middle index; a dedicated
          // view with an is-not-null filter realizes the SPEC 2.10 median
          // (upper-middle order statistic over non-null values) exactly
          medians.push({ alias, column: measure.column });
          return {
            measure,
            id,
            label,
            aliases: [{ key: "v", alias, aggregate: "median" }],
          };
        }
        expressions[alias] =
          measure.agg === "min"
            ? minGuardExpression(measure.column)
            : measure.agg === "max"
              ? maxGuardExpression(measure.column)
              : aliasExpression(measure.column);
        aggregates[alias] = measure.agg;
        return {
          measure,
          id,
          label,
          aliases: [{ key: "v", alias, aggregate: measure.agg }],
        };
      }
      case "rate": {
        const alias = `__ism_m${i}__`;
        expressions[alias] = rate100Expression(measure.column);
        aggregates[alias] = "avg";
        return {
          measure,
          id,
          label,
          aliases: [{ key: "v", alias, aggregate: "avg" }],
        };
      }
      case "n_of_N": {
        const p = `__ism_m${i}_p__`;
        const n = `__ism_m${i}_n__`;
        const N = `__ism_m${i}_nn__`;
        expressions[p] = rate100Expression(measure.column);
        expressions[n] = yes01Expression(measure.column);
        expressions[N] = notNull01Expression(measure.column);
        aggregates[p] = "avg";
        aggregates[n] = "sum";
        aggregates[N] = "sum";
        return {
          measure,
          id,
          label,
          aliases: [
            { key: "v", alias: p, aggregate: "avg" },
            { key: "n", alias: n, aggregate: "sum" },
            { key: "N", alias: N, aggregate: "sum" },
          ],
        };
      }
      default: {
        const exhaustive: never = measure;
        throw new Error(`unreachable measure ${String(exhaustive)}`);
      }
    }
  });
  return {
    plans,
    expressions,
    aggregates,
    columns: Object.keys(aggregates),
    medians,
  };
}

// ----------------------------------------------------------------- filters

type EngineFilter = [string, string] | [string, string, unknown];

function toEngineFilters(spec: PivotSpec): EngineFilter[] {
  const out: EngineFilter[] = [];
  for (const f of spec.filters) {
    if (f.op === "is null" || f.op === "is not null") {
      out.push([f.column, f.op]);
      continue;
    }
    const value = Array.isArray(f.value) ? [...f.value] : f.value;
    out.push([f.column, f.op, value]);
    // SPEC 2.10: comparisons never match null; the engine's != / not-in DO
    // include nulls (ENGINE_NOTES.md) — conjunct compensates uniformly.
    out.push([f.column, "is not null"]);
  }
  return out;
}

// ------------------------------------------------------------------ views

export interface MedianViewConfigs {
  readonly alias: string;
  readonly rows: object;
  readonly split?: object;
}

export interface EngineViewConfigs {
  readonly rows: object;
  readonly split?: object;
  readonly cols?: object;
  readonly medians: ReadonlyArray<MedianViewConfigs>;
}

/** PivotSpec -> the engine view configs runSpec executes (SPEC 2.6). */
export function toEngineView(spec: PivotSpec): EngineViewConfigs {
  const { expressions, aggregates, columns, medians } = planMeasures(spec);
  const filter = toEngineFilters(spec);
  const hasGroups = spec.groupBy.length > 0;
  const hasSplit = spec.splitBy.length > 0;
  const groupBy = hasGroups ? [...spec.groupBy] : [ISM_ALL];
  const constGroup = hasGroups ? {} : { [ISM_ALL]: ONE_EXPRESSION };
  const allExpressions = { ...expressions, ...constGroup };

  const rows = {
    group_by: groupBy,
    columns: [...columns],
    aggregates: { ...aggregates },
    expressions: allExpressions,
    filter,
  };

  const medianConfigs: MedianViewConfigs[] = medians.map((m) => {
    const medianExpressions = {
      ...constGroup,
      [m.alias]: medianCastExpression(m.column),
    };
    const medianBase = {
      group_by: groupBy,
      columns: [m.alias],
      aggregates: { [m.alias]: "median" },
      expressions: medianExpressions,
      filter: [...filter, [m.column, "is not null"] as EngineFilter],
    };
    return {
      alias: m.alias,
      rows: medianBase,
      ...(hasSplit
        ? { split: { ...medianBase, split_by: [...spec.splitBy] } }
        : {}),
    };
  });

  if (!hasSplit) return { rows, medians: medianConfigs };

  return {
    rows,
    split: {
      group_by: groupBy,
      split_by: [...spec.splitBy],
      columns: [...columns],
      aggregates: { ...aggregates },
      expressions: allExpressions,
      filter,
    },
    // aggregated view grouped BY the split dims: its leaf row paths are the
    // authoritative colPaths (split column names are lossy for "|" values)
    cols: {
      group_by: [...spec.splitBy],
      columns: [ISM_COUNT],
      aggregates: { [ISM_COUNT]: "count" },
      expressions: { [ISM_COUNT]: ONE_EXPRESSION },
      filter,
    },
    medians: medianConfigs,
  };
}

/**
 * Engine liveness guard. Perspective 3.8.0 gives NO clean rejection on a
 * deleted Table — every call hangs and throws an uncatchable async "null
 * pointer passed to rust". wasm-bindgen zeroes `__wbg_ptr` on free, so a
 * dead handle is detectable synchronously (ENGINE_NOTES.md).
 */
function isDeletedTable(table: object): boolean {
  const ptr = (table as { __wbg_ptr?: unknown }).__wbg_ptr;
  return typeof ptr === "number" && ptr === 0;
}

/** PivotSpec -> engine views -> GridModel. Engine failures become E_ENGINE. */
export async function runSpec(
  table: EngineTable,
  spec: PivotSpec,
  meta: { readonly datasetHash: string; readonly rows: number },
): Promise<Result<GridModel, StructuredError>> {
  if (isDeletedTable(table)) {
    return err(
      structuredError("E_ENGINE", "engine table has been deleted", {
        detail: { spec, meta },
      }),
    );
  }

  const { plans } = planMeasures(spec);
  const configs = toEngineView(spec);
  const views: EngineView[] = [];
  try {
    const open = async (config: object): Promise<EngineColumns> => {
      const view = await table.view(config);
      views.push(view);
      return (await view.to_columns()) as EngineColumns;
    };

    const rowsData = await open(configs.rows);
    const splitData = configs.split ? await open(configs.split) : undefined;
    const colsData = configs.cols ? await open(configs.cols) : undefined;

    const overlayRows: Record<string, EngineColumns> = {};
    const overlaySplit: Record<string, EngineColumns> = {};
    for (const m of configs.medians) {
      overlayRows[m.alias] = await open(m.rows);
      if (m.split) overlaySplit[m.alias] = await open(m.split);
    }

    return ok(
      shapeGrid({
        spec,
        plans,
        rowsData,
        splitData,
        colsData,
        overlayRows,
        overlaySplit,
        meta: { ...meta, specHash: specHash(spec) },
      }),
    );
  } catch (cause) {
    return err(
      structuredError("E_ENGINE", `engine call failed: ${String(cause)}`, {
        detail: { spec, meta },
      }),
    );
  } finally {
    for (const view of views) {
      await view.delete().catch(() => undefined);
    }
  }
}
