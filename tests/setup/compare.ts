// Golden comparator (S-7): integers (count, n, N, distinct count) exact;
// everything else within relative tolerance. Paths compare by lookup
// (SPEC 2.10) — engine ordering is not pinned by goldens.
import type { Cell, GridModel } from "@icebergsim/pivot-core";
import type { GoldenCell, GoldenGrid } from "./cases.js";

const ABS_EPS = 1e-12;

export function relClose(
  a: number | null,
  b: number | null,
  tol: number,
): boolean {
  if (a === null || b === null) return a === null && b === null;
  if (a === b) return true;
  const diff = Math.abs(a - b);
  return diff <= ABS_EPS || diff <= tol * Math.max(Math.abs(a), Math.abs(b));
}

function pathKey(path: readonly (string | null)[]): string {
  return JSON.stringify(path);
}

function isExactMeasure(measure: { id: string; kind: string }): boolean {
  return (
    measure.kind === "count" || measure.id.startsWith("distinct count:")
  );
}

/** Golden empty-cell values (SPEC 2.10) for a measure. */
function isEmptyCellGolden(
  cell: GoldenCell,
  measure: { id: string; kind: string },
): boolean {
  if (measure.kind === "count") return cell.v === 0;
  if (measure.kind === "n_of_N") {
    return cell.v === null && cell.n === 0 && cell.N === 0;
  }
  if (measure.id.startsWith("distinct count:")) return cell.v === 0;
  return cell.v === null;
}

function compareCell(
  got: Cell | null,
  want: GoldenCell,
  measure: { id: string; kind: string },
  tol: number,
  where: string,
  problems: string[],
): void {
  if (got === null) {
    if (!isEmptyCellGolden(want, measure)) {
      problems.push(`${where}: engine cell is null but golden is ${JSON.stringify(want)}`);
    }
    return;
  }
  const exact = isExactMeasure(measure);
  const vOk = exact
    ? got.v === want.v
    : relClose(got.v, want.v, tol);
  if (!vOk) {
    problems.push(`${where}: v got=${String(got.v)} want=${String(want.v)}`);
  }
  if (measure.kind === "n_of_N") {
    if (got.n !== want.n) {
      problems.push(`${where}: n got=${String(got.n)} want=${String(want.n)}`);
    }
    if (got.N !== want.N) {
      problems.push(`${where}: N got=${String(got.N)} want=${String(want.N)}`);
    }
  }
}

export function compareGridToGolden(
  grid: GridModel,
  golden: GoldenGrid,
  tol: number,
): string[] {
  const problems: string[] = [];

  if (grid.meta.rows !== golden.rows) {
    problems.push(`meta.rows got=${grid.meta.rows} want=${golden.rows}`);
  }
  if (JSON.stringify(grid.rowDims) !== JSON.stringify(golden.rowDims)) {
    problems.push(`rowDims mismatch`);
  }
  if (JSON.stringify(grid.colDims) !== JSON.stringify(golden.colDims)) {
    problems.push(`colDims mismatch`);
  }

  const gotMeasures = grid.measures.map((m) => `${m.id}/${m.kind}`);
  const wantMeasures = golden.measures.map((m) => `${m.id}/${m.kind}`);
  if (JSON.stringify(gotMeasures) !== JSON.stringify(wantMeasures)) {
    problems.push(
      `measures mismatch got=${gotMeasures.join(",")} want=${wantMeasures.join(",")}`,
    );
    return problems;
  }

  const rowIndex = new Map(grid.rowPaths.map((p, i) => [pathKey(p), i]));
  const colIndex = new Map(grid.colPaths.map((p, i) => [pathKey(p), i]));

  const wantRowKeys = golden.rowPaths.map(pathKey);
  const wantColKeys = golden.colPaths.map(pathKey);
  const gotRowKeys = [...rowIndex.keys()];
  const gotColKeys = [...colIndex.keys()];
  if (
    JSON.stringify([...gotRowKeys].sort()) !==
    JSON.stringify([...wantRowKeys].sort())
  ) {
    problems.push(
      `rowPaths set mismatch got=${gotRowKeys.join(" ")} want=${wantRowKeys.join(" ")}`,
    );
    return problems;
  }
  if (
    JSON.stringify([...gotColKeys].sort()) !==
    JSON.stringify([...wantColKeys].sort())
  ) {
    problems.push(
      `colPaths set mismatch got=${gotColKeys.join(" ")} want=${wantColKeys.join(" ")}`,
    );
    return problems;
  }

  golden.rowPaths.forEach((rp, wri) => {
    const gri = rowIndex.get(pathKey(rp));
    if (gri === undefined) return;
    golden.colPaths.forEach((cp, wci) => {
      const gci = colIndex.get(pathKey(cp));
      if (gci === undefined) return;
      golden.measures.forEach((m, mi) => {
        compareCell(
          grid.cells[gri]?.[gci]?.[mi] ?? null,
          golden.cells[wri]?.[wci]?.[mi] as GoldenCell,
          m,
          tol,
          `cell ${pathKey(rp)}x${pathKey(cp)} m=${m.id}`,
          problems,
        );
      });
    });
    golden.measures.forEach((m, mi) => {
      compareCell(
        grid.totals.row[gri]?.[mi] ?? null,
        golden.totals.row[wri]?.[mi] as GoldenCell,
        m,
        tol,
        `rowTotal ${pathKey(rp)} m=${m.id}`,
        problems,
      );
    });
  });

  golden.colPaths.forEach((cp, wci) => {
    const gci = colIndex.get(pathKey(cp));
    if (gci === undefined) return;
    golden.measures.forEach((m, mi) => {
      compareCell(
        grid.totals.col[gci]?.[mi] ?? null,
        golden.totals.col[wci]?.[mi] as GoldenCell,
        m,
        tol,
        `colTotal ${pathKey(cp)} m=${m.id}`,
        problems,
      );
    });
  });

  golden.measures.forEach((m, mi) => {
    compareCell(
      grid.totals.grand[mi] ?? null,
      golden.totals.grand[mi] as GoldenCell,
      m,
      tol,
      `grand m=${m.id}`,
      problems,
    );
  });

  const subIndex = new Map(
    grid.subtotals.map((s) => [pathKey(s.path), s]),
  );
  if (grid.subtotals.length !== golden.subtotals.length) {
    problems.push(
      `subtotals count got=${grid.subtotals.length} want=${golden.subtotals.length}`,
    );
  }
  for (const wantSub of golden.subtotals) {
    const gotSub = subIndex.get(pathKey(wantSub.path));
    if (!gotSub) {
      problems.push(`subtotal ${pathKey(wantSub.path)} missing`);
      continue;
    }
    golden.colPaths.forEach((cp, wci) => {
      const gci = colIndex.get(pathKey(cp));
      if (gci === undefined) return;
      golden.measures.forEach((m, mi) => {
        compareCell(
          gotSub.cells[gci]?.[mi] ?? null,
          wantSub.cells[wci]?.[mi] as GoldenCell,
          m,
          tol,
          `subcell ${pathKey(wantSub.path)}x${pathKey(cp)} m=${m.id}`,
          problems,
        );
      });
    });
    golden.measures.forEach((m, mi) => {
      compareCell(
        gotSub.total[mi] ?? null,
        wantSub.total[mi] as GoldenCell,
        m,
        tol,
        `subtotal ${pathKey(wantSub.path)} m=${m.id}`,
        problems,
      );
    });
  }

  return problems;
}
