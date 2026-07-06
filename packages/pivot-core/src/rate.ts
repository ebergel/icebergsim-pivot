// S-3 value mapping (SPEC 2.3): the single source of truth for yes/no
// normalization — 'yes' → 100, 'no' → 0, null → null, lowercase+trim.
// Phase-3 engine expressions must realize exactly these semantics; the
// differential goldens (B1/B2) verify that they do.
import type { CellValue } from "./types.js";

export function rate100Value(value: CellValue): number | null {
  if (value === null) return null;
  const s = String(value).trim().toLowerCase();
  if (s === "yes") return 100;
  if (s === "no") return 0;
  return null;
}

/** The 1/0/null indicator used for `n = sum(yes01)` (S-4). */
export function yes01Value(value: CellValue): number | null {
  const r = rate100Value(value);
  return r === null ? null : r / 100;
}
