// parse → infer → normalize → Dataset (SPEC 2.1). Copies inputs (FP-4).
import { err, ok, type Result } from "../result.js";
import { structuredError, type StructuredError } from "../errors.js";
import {
  ROWS_MAX,
  type DataColumn,
  type Dataset,
  type IngestWarning,
} from "../types.js";
import {
  coerce,
  inferColumnType,
  isYesNo,
  normalizeNull,
  type RawValue,
} from "./infer.js";

export interface NormalizeInput {
  readonly name: string;
  readonly header: ReadonlyArray<string>;
  readonly rows: ReadonlyArray<ReadonlyArray<RawValue>>;
  readonly rowsMax?: number;
}

export function normalize(
  input: NormalizeInput,
): Result<Dataset, StructuredError> {
  const { header, rows } = input;

  if (header.length === 0) {
    return err(structuredError("E_NO_COLUMNS", "dataset has no columns"));
  }
  const seen = new Set<string>();
  for (const name of header) {
    if (seen.has(name)) {
      return err(
        structuredError(
          "E_DUPLICATE_COLUMNS",
          `duplicate column name after trim: "${name}"`,
          { column: name },
        ),
      );
    }
    seen.add(name);
  }
  if (rows.length === 0) {
    return err(structuredError("E_EMPTY_DATA", "dataset has no rows"));
  }
  const rowsMax = input.rowsMax ?? ROWS_MAX;
  if (rows.length > rowsMax) {
    return err(
      structuredError(
        "E_TOO_LARGE",
        `dataset has ${rows.length} rows (max ${rowsMax})`,
      ),
    );
  }

  const warnings: IngestWarning[] = [];
  const columns: DataColumn[] = header.map((name, ci) => {
    const raw = rows.map((r) => normalizeNull(r[ci] ?? null));
    const { type, mixed } = inferColumnType(raw);
    if (mixed) {
      warnings.push({
        column: name,
        code: "W_MIXED_TYPES",
        message: `column "${name}" mixes numeric and non-numeric values; kept as string`,
      });
    }
    const values = raw.map((v) => (v === null ? null : coerce(v, type)));
    const nulls = values.filter((v) => v === null).length;
    return {
      name,
      type,
      yesno: type === "string" && isYesNo(values),
      nulls,
      values,
    };
  });

  return ok({
    name: input.name,
    rows: rows.length,
    columns,
    warnings,
  });
}
