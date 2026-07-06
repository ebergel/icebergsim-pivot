// Formatters (VIEWS 6.3): typesetting ONLY — no aggregation, division, or
// derivation (P-V1). `n/N (p %)` typesets three engine numbers side by side.
import type { Cell, GridMeasure, PathComponent } from "@icebergsim/pivot-core";

export const NULL_GLYPH = "—";

/** Thousands separators for integers (S-6 table rules). */
export function formatInt(value: number | null | undefined): string {
  if (value === null || value === undefined) return NULL_GLYPH;
  return value.toLocaleString("en-US", { maximumFractionDigits: 0 });
}

/** Rates render to 1 decimal (VIEWS 6.3). */
export function formatRate(value: number | null | undefined): string {
  if (value === null || value === undefined) return NULL_GLYPH;
  return value.toFixed(1);
}

/** Generic aggregate: integers plain, floats to 2 decimals. */
export function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined) return NULL_GLYPH;
  if (Number.isInteger(value)) return formatInt(value);
  return value.toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

/** One measure value inside one grid cell -> display text (S-6). */
export function formatCell(
  cell: Cell | null | undefined,
  measure: GridMeasure,
): string {
  if (cell === null || cell === undefined) return NULL_GLYPH;
  switch (measure.kind) {
    case "count":
      return formatInt(cell.v);
    case "rate":
      return formatRate(cell.v);
    case "n_of_N":
      return `${formatInt(cell.n ?? 0)}/${formatInt(cell.N ?? 0)} (${
        cell.v === null ? NULL_GLYPH : formatRate(cell.v)
      } %)`;
    case "agg":
      return measure.id.startsWith("distinct count:")
        ? formatInt(cell.v)
        : formatNumber(cell.v);
    default: {
      const exhaustive: never = measure.kind;
      return String(exhaustive);
    }
  }
}

export function formatPathComponent(c: PathComponent): string {
  return c === null ? "(null)" : c;
}

export function formatPath(path: ReadonlyArray<PathComponent>): string {
  return path.map(formatPathComponent).join(" / ");
}
