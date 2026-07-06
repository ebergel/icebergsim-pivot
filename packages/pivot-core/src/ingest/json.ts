// JSON parsing: array-of-objects or column-oriented (SPEC 2.1).
import { err, ok, type Result } from "../result.js";
import { structuredError, type StructuredError } from "../errors.js";
import type { RawValue } from "./infer.js";

export interface RawJsonTable {
  readonly header: ReadonlyArray<string>;
  /** JSON scalars, [row][col] aligned to header */
  readonly rows: ReadonlyArray<ReadonlyArray<RawValue>>;
}

function isScalar(v: unknown): v is RawValue {
  return (
    v === null ||
    typeof v === "string" ||
    typeof v === "number" ||
    typeof v === "boolean"
  );
}

export function parseJson(text: string): Result<RawJsonTable, StructuredError> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (e) {
    return err(
      structuredError("E_PARSE", `JSON parse error: ${String(e)}`),
    );
  }

  if (Array.isArray(parsed)) {
    // array-of-objects; header = union of keys in first-seen order
    const header: string[] = [];
    const seen = new Set<string>();
    for (const [i, row] of parsed.entries()) {
      if (row === null || typeof row !== "object" || Array.isArray(row)) {
        return err(
          structuredError("E_PARSE", "array items must be objects", {
            row: i,
          }),
        );
      }
      for (const key of Object.keys(row as object)) {
        const trimmed = key.trim();
        if (!seen.has(trimmed)) {
          seen.add(trimmed);
          header.push(trimmed);
        }
      }
    }
    const rows: RawValue[][] = [];
    for (const [i, row] of (parsed as Record<string, unknown>[]).entries()) {
      const byTrimmed = new Map<string, unknown>(
        Object.entries(row).map(([k, v]) => [k.trim(), v]),
      );
      const out: RawValue[] = [];
      for (const name of header) {
        const v = byTrimmed.has(name) ? byTrimmed.get(name) : null;
        if (!isScalar(v)) {
          return err(
            structuredError("E_PARSE", "nested values are not supported", {
              row: i,
              column: name,
            }),
          );
        }
        out.push(v);
      }
      rows.push(out);
    }
    return ok({ header, rows });
  }

  if (parsed !== null && typeof parsed === "object") {
    // column-oriented: { col: [values...] }
    const entries = Object.entries(parsed as Record<string, unknown>);
    const header = entries.map(([k]) => k.trim());
    const columns: RawValue[][] = [];
    let length = -1;
    for (const [name, values] of entries) {
      if (!Array.isArray(values)) {
        return err(
          structuredError("E_PARSE", "column-oriented values must be arrays", {
            column: name.trim(),
          }),
        );
      }
      if (length === -1) length = values.length;
      if (values.length !== length) {
        return err(
          structuredError("E_PARSE", "column lengths differ", {
            column: name.trim(),
          }),
        );
      }
      for (const [i, v] of values.entries()) {
        if (!isScalar(v)) {
          return err(
            structuredError("E_PARSE", "nested values are not supported", {
              row: i,
              column: name.trim(),
            }),
          );
        }
      }
      columns.push(values as RawValue[]);
    }
    const rows: RawValue[][] = [];
    for (let i = 0; i < Math.max(length, 0); i++) {
      rows.push(columns.map((c) => c[i] ?? null));
    }
    return ok({ header, rows });
  }

  return err(structuredError("E_PARSE", "JSON must be an array or object"));
}
