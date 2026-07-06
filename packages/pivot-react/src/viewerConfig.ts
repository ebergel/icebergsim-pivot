// Track-1 viewer config ↔ PivotSpec mapping (SPEC 2.2). Bidirectional for
// the SUPPORTED SUBSET (count / agg / rate measures, filters, sort, dims,
// plugin); everything else the viewer emits — free-typed user expressions,
// settings, plugin_config, columns_config, theme, title — is preserved
// opaquely in rendererOptions.viewerExtra and round-trips untouched.
// n_of_N degrades to its rate expression in Track 1 (the viewer has no
// composite cells).
import {
  ONE_EXPRESSION,
  rate100Expression,
  specTitle,
  type Aggregator,
  type Filter,
  type FilterOp,
  type Measure,
  type PivotSpec,
  type Sort,
} from "@icebergsim/pivot-core";

/** Structural subset of the viewer's ViewerConfigUpdate. */
export interface ViewerConfig {
  plugin?: string;
  group_by?: string[];
  split_by?: string[];
  columns?: (string | null)[];
  aggregates?: Record<string, unknown>;
  filter?: [string, string, unknown][];
  sort?: [string, string][];
  expressions?: Record<string, string>;
  [key: string]: unknown;
}

const COUNT_ALIAS = "Count";

const AGGREGATORS: ReadonlySet<string> = new Set([
  "sum",
  "avg",
  "min",
  "max",
  "median",
  "distinct count",
]);

const FILTER_OPS: ReadonlySet<string> = new Set([
  "==",
  "!=",
  "in",
  "not in",
  ">",
  "<",
  ">=",
  "<=",
  "is null",
  "is not null",
]);

const MAPPED_KEYS = new Set([
  "plugin",
  "group_by",
  "split_by",
  "columns",
  "aggregates",
  "filter",
  "sort",
  "expressions",
  "title", // handled by the VIEWS 6.2.1 mapping rule, not passed opaquely
]);

// VIEWS 6.2.2 (v1.1): the datagrid's editing key in the pinned engine is
// plugin_config.edit_mode (READ_ONLY | EDIT | SELECT_*) — see ENGINE_NOTES.md.
// Editing is forced off on every restore; viewerExtra cannot re-enable it.
const EDIT_MODE_LOCKED = "READ_ONLY";

function lockEditing(config: ViewerConfig): void {
  const pluginConfig =
    typeof config["plugin_config"] === "object" &&
    config["plugin_config"] !== null
      ? (config["plugin_config"] as Record<string, unknown>)
      : {};
  config["plugin_config"] = { ...pluginConfig, edit_mode: EDIT_MODE_LOCKED };
}

function rateAlias(column: string): string {
  return `% Yes — ${column}`;
}

/** Recover the column of a rate100 expression, or null. */
function rateColumnOf(expression: string): string | null {
  const m = /^if\(is_null\("((?:[^"])+)"\)/.exec(expression);
  if (!m) return null;
  const column = m[1] as string;
  return expression === rate100Expression(column) ? column : null;
}

export function specToViewerConfig(spec: PivotSpec): ViewerConfig {
  const extra = (spec.rendererOptions?.["viewerExtra"] ?? {}) as Record<
    string,
    unknown
  >;
  const config: ViewerConfig = { ...extra };

  config.group_by = [...spec.groupBy];
  config.split_by = [...spec.splitBy];
  config.filter = spec.filters.map((f) => [
    f.column,
    f.op,
    f.value === undefined ? null : f.value,
  ]);
  config.sort = (spec.sort ?? []).map((s) => [s.column, s.dir]);
  config.plugin = spec.plugin ?? "Datagrid";

  // opaque column state wins when present (perfect config round-trip)
  if (!("columns" in extra)) {
    const columns: string[] = [];
    const aggregates: Record<string, string> = {};
    const expressions: Record<string, string> = {};
    for (const m of spec.measures) {
      switch (m.kind) {
        case "count":
          columns.push(COUNT_ALIAS);
          expressions[COUNT_ALIAS] = ONE_EXPRESSION;
          aggregates[COUNT_ALIAS] = "count";
          break;
        case "agg":
          columns.push(m.column);
          aggregates[m.column] = m.agg;
          break;
        case "rate":
        case "n_of_N": {
          const alias = rateAlias(m.column);
          columns.push(alias);
          expressions[alias] = rate100Expression(m.column);
          aggregates[alias] = "avg";
          break;
        }
        default: {
          const exhaustive: never = m;
          throw new Error(`unreachable measure ${String(exhaustive)}`);
        }
      }
    }
    config.columns = columns;
    config.aggregates = aggregates;
    config.expressions = expressions;
  }

  // VIEWS 6.2.1: a user-saved title wins; otherwise the generated auto-title
  const extraTitle = extra["title"];
  config["title"] =
    typeof extraTitle === "string" && extraTitle !== ""
      ? extraTitle
      : specTitle(spec);

  lockEditing(config);
  return config;
}

export function viewerConfigToSpec(
  config: ViewerConfig,
  opts: { readonly dataset: string },
): PivotSpec {
  const groupBy = [...(config.group_by ?? [])];
  const splitBy = [...(config.split_by ?? [])];

  const filters: Filter[] = (config.filter ?? [])
    .filter((f) => FILTER_OPS.has(f[1]))
    .map(([column, op, value]) => {
      const base = { column, op: op as FilterOp };
      if (value === null || value === undefined) return base;
      return { ...base, value: value as NonNullable<Filter["value"]> };
    });

  const sort: Sort[] = (config.sort ?? []).map(([column, dir]) => ({
    column,
    dir: dir === "desc" ? "desc" : "asc",
  }));

  const expressions = config.expressions ?? {};
  const aggregates = config.aggregates ?? {};
  const measures: Measure[] = [];
  let allRecognized = true;
  for (const col of config.columns ?? []) {
    if (col === null) {
      allRecognized = false;
      continue;
    }
    const expr = expressions[col];
    if (expr === ONE_EXPRESSION && aggregates[col] === "count") {
      measures.push({ kind: "count" });
      continue;
    }
    if (expr !== undefined) {
      const rateColumn = rateColumnOf(expr);
      if (rateColumn !== null && aggregates[col] === "avg") {
        measures.push({ kind: "rate", column: rateColumn });
        continue;
      }
      allRecognized = false; // free-typed user expression
      continue;
    }
    const agg = aggregates[col];
    if (typeof agg === "string" && AGGREGATORS.has(agg)) {
      measures.push({ kind: "agg", column: col, agg: agg as Aggregator });
      continue;
    }
    allRecognized = false; // plain column without a subset aggregate
  }

  const viewerExtra: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(config)) {
    if (!MAPPED_KEYS.has(key) && value !== undefined) {
      viewerExtra[key] = value;
    }
  }
  if (!allRecognized) {
    // preserve the exact column state opaquely; keep the spec valid
    viewerExtra["columns"] = config.columns;
    viewerExtra["aggregates"] = config.aggregates;
    viewerExtra["expressions"] = config.expressions;
  }
  if (measures.length === 0) measures.push({ kind: "count" });

  // VIEWS 6.2.2: the stashed plugin_config never carries an edit mode — the
  // lock re-applies on restore, so a round-trip cannot resurrect editing
  const rawPluginConfig = viewerExtra["plugin_config"];
  if (typeof rawPluginConfig === "object" && rawPluginConfig !== null) {
    const { edit_mode: _locked, ...rest } = rawPluginConfig as Record<
      string,
      unknown
    >;
    if (Object.keys(rest).length > 0) viewerExtra["plugin_config"] = rest;
    else delete viewerExtra["plugin_config"];
  }

  // VIEWS 6.2.1: only a USER title round-trips into viewerExtra; a title equal
  // to the auto-title (or a cleared one) stays out, so titling remains
  // generator-driven until the user actually types one
  const autoTitle = specTitle({
    schema: "ism.pivot.spec/1",
    dataset: opts.dataset,
    groupBy,
    splitBy,
    measures,
    filters,
    track: "explorer",
  });
  const savedTitle = config["title"];
  if (
    typeof savedTitle === "string" &&
    savedTitle !== "" &&
    savedTitle !== autoTitle
  ) {
    viewerExtra["title"] = savedTitle;
  }

  return {
    schema: "ism.pivot.spec/1",
    dataset: opts.dataset,
    groupBy,
    splitBy,
    measures,
    filters,
    ...(sort.length ? { sort } : {}),
    track: "explorer",
    ...(typeof config.plugin === "string" ? { plugin: config.plugin } : {}),
    ...(Object.keys(viewerExtra).length
      ? { rendererOptions: { viewerExtra } }
      : {}),
  };
}
