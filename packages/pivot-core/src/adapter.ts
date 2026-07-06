// Engine adapter (SPEC 2.6). Phase 2 ships toEngineColumns and the E_ENGINE
// error boundary of runSpec; the pivot logic itself lands in Phase 3.
import { err, type Result } from "./result.js";
import { structuredError, type StructuredError } from "./errors.js";
import type { ColumnType, Dataset, GridModel, PivotSpec } from "./types.js";

/** Structural stand-in for a Perspective Table (browser or Node runtime). */
export interface EngineTable {
  readonly view: (config?: object) => Promise<unknown>;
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

function notImplemented(name: string): Error {
  return new Error(`NOT_IMPLEMENTED: ${name}`);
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
  let schema: Record<string, string>;
  try {
    schema = await table.schema();
  } catch (cause) {
    return err(
      structuredError("E_ENGINE", `engine call failed: ${String(cause)}`, {
        detail: { spec, meta },
      }),
    );
  }
  void schema;
  throw notImplemented("runSpec pivot path (Phase 3)");
}
