// PivotSpec validation (SPEC 2.2): E_BAD_SPEC with field-level context.
import { err, ok, type Result } from "./result.js";
import { structuredError, type StructuredError } from "./errors.js";
import type { Aggregator, Dataset, FilterOp, PivotSpec } from "./types.js";

const FILTER_OPS: ReadonlySet<FilterOp> = new Set([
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

const AGGREGATORS: ReadonlySet<Aggregator> = new Set([
  "sum",
  "avg",
  "min",
  "max",
  "median",
  "distinct count",
]);

export function validateSpec(
  spec: PivotSpec,
  dataset: Dataset,
): Result<PivotSpec, StructuredError> {
  const byName = new Map(dataset.columns.map((c) => [c.name, c]));

  const bad = (field: string, message: string) =>
    err(structuredError("E_BAD_SPEC", message, { field }));

  for (const dim of [...spec.groupBy, ...spec.splitBy]) {
    if (!byName.has(dim)) {
      return bad(dim, `unknown column "${dim}" in groupBy/splitBy`);
    }
  }

  if (spec.measures.length === 0) {
    return bad("measures", "spec must declare at least one measure");
  }
  for (const m of spec.measures) {
    if (m.kind === "count") continue;
    const col = byName.get(m.column);
    if (!col) {
      return bad(m.column, `unknown column "${m.column}" in measure`);
    }
    if (m.kind === "agg" && !AGGREGATORS.has(m.agg)) {
      return bad(String(m.agg), `unknown aggregator "${String(m.agg)}"`);
    }
    if ((m.kind === "rate" || m.kind === "n_of_N") && !col.yesno) {
      return bad(
        m.column,
        `measure ${m.kind} requires a yes/no column; "${m.column}" is not`,
      );
    }
  }

  for (const f of spec.filters) {
    if (!byName.has(f.column)) {
      return bad(f.column, `unknown column "${f.column}" in filter`);
    }
    if (!FILTER_OPS.has(f.op)) {
      return bad(String(f.op), `unknown filter op "${String(f.op)}"`);
    }
    const needsValue = f.op !== "is null" && f.op !== "is not null";
    if (needsValue && f.value === undefined) {
      return bad(f.column, `filter op "${f.op}" requires a value`);
    }
    const needsList = f.op === "in" || f.op === "not in";
    if (needsList && !Array.isArray(f.value)) {
      return bad(f.column, `filter op "${f.op}" requires an array value`);
    }
  }

  return ok(spec);
}
