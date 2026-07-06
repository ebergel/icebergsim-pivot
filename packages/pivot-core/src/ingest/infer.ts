// SPEC 2.1 type inference. Null tokens ('', NA, N/A, null — case-insensitive,
// trimmed) normalize BEFORE inference; numeric literals must be canonical
// (no leading zeros, no leading '+') so zero-padded codes stay strings.
import type { CellValue, ColumnType } from "../types.js";

const NULL_TOKENS = new Set(["", "na", "n/a", "null"]);
const INT_RE = /^-?(0|[1-9][0-9]*)$/;
const FLOAT_RE = /^-?(0|[1-9][0-9]*)(\.[0-9]+)?([eE][+-]?[0-9]+)?$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME_RE =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})?$/;

export function isNullToken(raw: string): boolean {
  return NULL_TOKENS.has(raw.trim().toLowerCase());
}

/** Raw parser cell: string (CSV) or JSON scalar. */
export type RawValue = string | number | boolean | null;

/** Null-normalize a raw value (SPEC 2.1). */
export function normalizeNull(raw: RawValue): RawValue {
  if (raw === null) return null;
  if (typeof raw === "string" && isNullToken(raw)) return null;
  return raw;
}

export interface InferredColumn {
  readonly type: ColumnType;
  readonly mixed: boolean;
}

function stringType(s: string): ColumnType {
  if (INT_RE.test(s)) return "integer";
  if (FLOAT_RE.test(s)) return "float";
  if (DATE_RE.test(s)) return "date";
  if (DATETIME_RE.test(s)) return "datetime";
  if (s.toLowerCase() === "true" || s.toLowerCase() === "false") {
    return "boolean";
  }
  return "string";
}

/**
 * Infer a column type from null-normalized values (SPEC 2.1 order:
 * integer → float → date → datetime → boolean → string). `mixed` flags a
 * numeric/string mixture (W_MIXED_TYPES; never a silent coercion).
 */
export function inferColumnType(
  values: ReadonlyArray<RawValue>,
): InferredColumn {
  const nonNull = values.filter((v): v is string | number | boolean => v !== null);
  if (nonNull.length === 0) return { type: "string", mixed: false }; // SPEC 2.10

  const kinds = new Set<ColumnType>();
  for (const v of nonNull) {
    if (typeof v === "number") {
      kinds.add(Number.isInteger(v) ? "integer" : "float");
    } else if (typeof v === "boolean") {
      kinds.add("boolean");
    } else {
      kinds.add(stringType(v));
    }
  }

  const has = (t: ColumnType): boolean => kinds.has(t);
  if (kinds.size === 1) return { type: [...kinds][0] as ColumnType, mixed: false };
  if (kinds.size === 2 && has("integer") && has("float")) {
    return { type: "float", mixed: false };
  }
  // any other mixture falls back to string; numeric+non-numeric warns
  const numeric = has("integer") || has("float");
  const nonNumeric = [...kinds].some((t) => t !== "integer" && t !== "float");
  return { type: "string", mixed: numeric && nonNumeric };
}

/** Parse a null-normalized raw value into the typed cell for `type`. */
export function coerce(value: RawValue, type: ColumnType): CellValue {
  if (value === null) return null;
  switch (type) {
    case "integer":
    case "float":
      return typeof value === "number" ? value : Number(value);
    case "boolean":
      return typeof value === "boolean"
        ? value
        : String(value).toLowerCase() === "true";
    case "date":
    case "datetime":
    case "string":
      return typeof value === "string" ? value : String(value);
    default: {
      const exhaustive: never = type;
      throw new Error(`unreachable column type ${String(exhaustive)}`);
    }
  }
}

/** SPEC 2.1 yes/no detection on a string column's non-null values. */
export function isYesNo(values: ReadonlyArray<CellValue>): boolean {
  let seen = false;
  for (const v of values) {
    if (v === null) continue;
    const s = String(v).trim().toLowerCase();
    if (s !== "yes" && s !== "no") return false;
    seen = true;
  }
  return seen;
}
