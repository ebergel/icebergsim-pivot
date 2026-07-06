// specTitle (VIEWS 6.2.1, spec v1.1): auto-title a view from its spec —
// pure string formatting over spec fields, no data values involved.
// Canonical outputs are pinned by case L1; measure labels are shared with
// <SpecLegend> (VIEWS 6.6) via measureLabel.
import type { Measure, PivotSpec } from "./types.js";

function capitalize(s: string): string {
  return s.length === 0 ? s : `${s[0]!.toUpperCase()}${s.slice(1)}`;
}

/** Measure display label (VIEWS 6.6): Count · Sum of x · Rate of y · n/N of z. */
export function measureLabel(m: Measure): string {
  switch (m.kind) {
    case "count":
      return "Count";
    case "agg":
      return `${capitalize(m.agg)} of ${m.column}`;
    case "rate":
      return `Rate of ${m.column}`;
    case "n_of_N":
      return `n/N of ${m.column}`;
    default: {
      const exhaustive: never = m;
      throw new Error(`unreachable measure ${String(exhaustive)}`);
    }
  }
}

/**
 * "<Measure labels> — <groupBy joined ›> × <splitBy joined ›>"; the × clause
 * is dropped when splitBy is empty; with no dimensions at all the title is
 * "<Measures> — overall".
 */
export function specTitle(spec: PivotSpec): string {
  const measures = spec.measures.map(measureLabel).join(", ");
  const group = spec.groupBy.join(" › ");
  const split = spec.splitBy.join(" › ");
  const dims = [group, split === "" ? "" : `× ${split}`]
    .filter((part) => part !== "")
    .join(" ");
  return `${measures} — ${dims === "" ? "overall" : dims}`;
}
