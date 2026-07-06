// Assert a GridModel against the inline hand-verified expectations of a
// Tier-A case (cases.yaml `expect`), mirroring the oracle's self-check.
import type { Cell, GridModel } from "@icebergsim/pivot-core";
import type { CaseYaml } from "./cases.js";
import { relClose } from "./compare.js";

function key(parts: readonly (string | null)[]): string {
  return parts.map((p) => (p === null ? "null" : p)).join("|");
}

export function gridLookup(
  grid: GridModel,
): Map<string, readonly (Cell | null)[]> {
  const out = new Map<string, readonly (Cell | null)[]>();
  grid.rowPaths.forEach((rp, ri) => {
    out.set(`row:${key(rp)}`, grid.totals.row[ri] ?? []);
    grid.colPaths.forEach((cp, ci) => {
      out.set(`cell:${key([...rp, ...cp])}`, grid.cells[ri]?.[ci] ?? []);
    });
  });
  grid.colPaths.forEach((cp, ci) => {
    out.set(`col:${key(cp)}`, grid.totals.col[ci] ?? []);
  });
  for (const st of grid.subtotals) {
    out.set(`subrow:${key(st.path)}`, st.total);
    grid.colPaths.forEach((cp, ci) => {
      out.set(`subcell:${key([...st.path, ...cp])}`, st.cells[ci] ?? []);
    });
  }
  out.set("grand:", grid.totals.grand);
  return out;
}

function cellValue(
  cells: readonly (Cell | null)[],
  measures: GridModel["measures"],
  name: string,
): number | null | undefined {
  for (let i = 0; i < measures.length; i++) {
    const m = measures[i];
    const cell = cells[i];
    if (!m) continue;
    const value = cell === null || cell === undefined ? null : cell;
    if (name === "count" && m.id === "count") return value?.v ?? 0;
    if (
      ["sum", "avg", "min", "max", "median"].includes(name) &&
      m.id.startsWith(`${name}:`)
    ) {
      return value?.v ?? null;
    }
    if (
      name === "rate" &&
      (m.id.startsWith("rate:") || m.id.startsWith("n_of_N:"))
    ) {
      return value?.v ?? null;
    }
    if ((name === "n" || name === "N") && m.id.startsWith("n_of_N:")) {
      return value === null ? 0 : value[name];
    }
  }
  return undefined;
}

const SECTIONS: readonly (readonly [string, string])[] = [
  ["cells", "cell:"],
  ["row_totals", "row:"],
  ["subtotal_cells", "subcell:"],
  ["subtotal_totals", "subrow:"],
  ["col_totals", "col:"],
];

const EXACT_NAMES = new Set(["count", "n", "N"]);

export function assertInline(
  grid: GridModel,
  c: CaseYaml,
  tol: number,
): string[] {
  const problems: string[] = [];
  const lookup = gridLookup(grid);
  const expect = c.expect;
  if (!expect) return ["case has no inline expectations"];

  const entries: [string, Record<string, number | null>][] = [];
  for (const [section, prefix] of SECTIONS) {
    const data = (expect as Record<string, unknown>)[section] as
      | Record<string, Record<string, number | null>>
      | undefined;
    if (!data) continue;
    for (const [p, values] of Object.entries(data)) {
      entries.push([`${prefix}${p}`, values]);
    }
  }
  if (expect.grand) {
    entries.push(["grand:", expect.grand as Record<string, number | null>]);
  }

  for (const [lookupKey, values] of entries) {
    const cells = lookup.get(lookupKey);
    if (!cells) {
      problems.push(`path ${lookupKey} missing from grid`);
      continue;
    }
    for (const [name, want] of Object.entries(values)) {
      const got = cellValue(cells, grid.measures, name);
      if (got === undefined) {
        problems.push(`${lookupKey}: no measure provides ${name}`);
        continue;
      }
      const okValue = EXACT_NAMES.has(name)
        ? got === want
        : relClose(got, want, tol);
      if (!okValue) {
        problems.push(
          `${lookupKey} ${name}: got=${String(got)} want=${String(want)}`,
        );
      }
    }
  }
  return problems;
}
