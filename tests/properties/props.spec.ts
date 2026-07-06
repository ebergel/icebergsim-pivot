// Tier P — property tests (BUILD_PLAN 3.2), materialized from spec/cases.yaml.
// Engine-involving properties (P1-P5) run against the real engine in Node.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  datasetHash,
  ingest,
  rate100Value,
  runSpec,
  specToPermalink,
  permalinkToSpec,
  unwrap,
  yes01Value,
  type Cell,
  type Dataset,
  type Filter,
  type GridModel,
  type PivotSpec,
} from "@icebergsim/pivot-core";
import { loadCases } from "../setup/cases.js";
import { tableFromDataset } from "../setup/engine.js";
import { gridLookup } from "../setup/inline.js";
import { relClose } from "../setup/compare.js";
import {
  datasetArb,
  datasetToJson,
  specArb,
  type GenDataset,
  type GenSpecParts,
} from "../setup/gen.js";

const doc = loadCases();
const TOL = doc.defaults.tolerance;
const pCases = doc.cases.filter((c) => c.tier === "P");

function params(id: string): { maxRows: number; maxCols: number } {
  const c = pCases.find((x) => x.id === id);
  if (!c) throw new Error(`case ${id} missing from cases.yaml`);
  return {
    maxRows: c.params?.["maxRows"] ?? 60,
    maxCols: c.params?.["maxCols"] ?? 5,
  };
}

function ingestGen(ds: GenDataset, name: string): Dataset {
  return unwrap(ingest({ kind: "json", name, text: datasetToJson(ds) }));
}

function toSpec(parts: GenSpecParts, dataset: string): PivotSpec {
  return {
    schema: "ism.pivot.spec/1",
    dataset,
    groupBy: parts.groupBy,
    splitBy: parts.splitBy,
    measures: parts.measures,
    filters: parts.filters,
    track: "report",
  };
}

async function gridOf(ds: Dataset, spec: PivotSpec): Promise<GridModel> {
  const table = await tableFromDataset(ds);
  return unwrap(
    await runSpec(table, spec, { datasetHash: datasetHash(ds), rows: ds.rows }),
  );
}

/** Tolerant semantic equality via path lookup (order-insensitive). */
function compareGrids(a: GridModel, b: GridModel): string[] {
  const problems: string[] = [];
  const la = gridLookup(a);
  const lb = gridLookup(b);
  const keysA = [...la.keys()].sort();
  const keysB = [...lb.keys()].sort();
  if (JSON.stringify(keysA) !== JSON.stringify(keysB)) {
    return [`lookup keys differ: ${keysA.length} vs ${keysB.length}`];
  }
  for (const key of keysA) {
    const cellsA = la.get(key) as readonly (Cell | null)[];
    const cellsB = lb.get(key) as readonly (Cell | null)[];
    for (let i = 0; i < Math.max(cellsA.length, cellsB.length); i++) {
      const ca = cellsA[i] ?? null;
      const cb = cellsB[i] ?? null;
      if ((ca === null) !== (cb === null)) {
        problems.push(`${key}[${i}]: null-ness differs`);
        continue;
      }
      if (ca === null || cb === null) continue;
      if (!relClose(ca.v, cb.v, TOL)) {
        problems.push(`${key}[${i}].v: ${String(ca.v)} vs ${String(cb.v)}`);
      }
      if (ca.n !== cb.n || ca.N !== cb.N) {
        problems.push(`${key}[${i}].n/N differ`);
      }
    }
  }
  return problems;
}

/** Test-side filter application on raw generator rows (SPEC 2.10 nulls). */
function applyFilterRows(
  rows: readonly Readonly<Record<string, unknown>>[],
  filters: readonly Filter[],
): Readonly<Record<string, unknown>>[] {
  return rows.filter((row) =>
    filters.every((f) => {
      const v = row[f.column] as string | number | null | undefined;
      if (f.op === "is null") return v === null || v === undefined;
      if (f.op === "is not null") return v !== null && v !== undefined;
      if (v === null || v === undefined) return false;
      const val = f.value as string | number;
      switch (f.op) {
        case "==":
          return v === val;
        case "!=":
          return v !== val;
        case ">":
          return (v as number) > (val as number);
        case "<":
          return (v as number) < (val as number);
        case ">=":
          return (v as number) >= (val as number);
        case "<=":
          return (v as number) <= (val as number);
        case "in":
          return (f.value as readonly unknown[]).includes(v);
        case "not in":
          return !(f.value as readonly unknown[]).includes(v);
        default:
          return false;
      }
    }),
  );
}

const dsAndSpec = (maxRows: number, maxCols: number) =>
  datasetArb(maxRows, maxCols).chain((ds) =>
    specArb(ds).map((spec) => ({ ds, spec })),
  );

describe("P1_row_order_invariance [P]", () => {
  it("permuting dataset rows leaves the grid unchanged", async () => {
    const { maxRows, maxCols } = params("P1_row_order_invariance");
    await fc.assert(
      fc.asyncProperty(
        dsAndSpec(maxRows, maxCols),
        fc.infiniteStream(fc.nat()),
        async ({ ds, spec }, seeds) => {
          const shuffled = [...ds.rows];
          const it2 = seeds[Symbol.iterator]();
          for (let i = shuffled.length - 1; i > 0; i--) {
            const j = (it2.next().value as number) % (i + 1);
            const a = shuffled[i] as Readonly<Record<string, unknown>>;
            shuffled[i] = shuffled[j] as Readonly<Record<string, unknown>>;
            shuffled[j] = a;
          }
          const g1 = await gridOf(ingestGen(ds, "p1a"), toSpec(spec, "p1a"));
          const g2 = await gridOf(
            ingestGen({ ...ds, rows: shuffled }, "p1b"),
            toSpec(spec, "p1b"),
          );
          expect(compareGrids(g1, g2)).toEqual([]);
        },
      ),
    );
  });
});

describe("P2_concat_additivity [P]", () => {
  it("count/n/N/sum additive; pooled rate within [min,max]", async () => {
    const { maxRows, maxCols } = params("P2_concat_additivity");
    await fc.assert(
      fc.asyncProperty(
        dsAndSpec(maxRows, maxCols),
        fc.nat(),
        async ({ ds, spec }, cutSeed) => {
          fc.pre(ds.rows.length >= 2);
          fc.pre(spec.filters.length === 0); // additivity is about aggregation
          const cut = 1 + (cutSeed % (ds.rows.length - 1));
          const a: GenDataset = { ...ds, rows: ds.rows.slice(0, cut) };
          const b: GenDataset = { ...ds, rows: ds.rows.slice(cut) };
          const dsA = ingestGen(a, "p2a");
          const dsB = ingestGen(b, "p2b");
          const dsAll = ingestGen(ds, "p2all");
          // halves must infer the same schema for cellwise comparability
          const typesOf = (d: Dataset) =>
            JSON.stringify(d.columns.map((c) => [c.name, c.type]));
          fc.pre(typesOf(dsA) === typesOf(dsAll));
          fc.pre(typesOf(dsB) === typesOf(dsAll));

          const gA = gridLookup(await gridOf(dsA, toSpec(spec, "p2a")));
          const gB = gridLookup(await gridOf(dsB, toSpec(spec, "p2b")));
          const gAll = await gridOf(dsAll, toSpec(spec, "p2all"));
          const lAll = gridLookup(gAll);

          for (const [key, cellsAll] of lAll) {
            const cellsA = gA.get(key);
            const cellsB = gB.get(key);
            gAll.measures.forEach((m, mi) => {
              const whole = cellsAll[mi];
              if (whole === null || whole === undefined) return;
              const partA = cellsA?.[mi] ?? null;
              const partB = cellsB?.[mi] ?? null;
              const va = partA?.v ?? null;
              const vb = partB?.v ?? null;
              if (m.kind === "count" || m.id.startsWith("sum:")) {
                const sum =
                  (va ?? (m.kind === "count" ? 0 : 0)) +
                  (vb ?? (m.kind === "count" ? 0 : 0));
                if (m.kind === "count") {
                  expect(whole.v).toBe(sum);
                } else if (va !== null || vb !== null) {
                  expect(relClose(whole.v, sum, 1e-9)).toBe(true);
                }
              }
              if (m.kind === "n_of_N") {
                expect(whole.n).toBe((partA?.n ?? 0) + (partB?.n ?? 0));
                expect(whole.N).toBe((partA?.N ?? 0) + (partB?.N ?? 0));
              }
              if (
                (m.kind === "rate" || m.kind === "n_of_N") &&
                va !== null &&
                vb !== null &&
                whole.v !== null
              ) {
                const lo = Math.min(va, vb) - 1e-9;
                const hi = Math.max(va, vb) + 1e-9;
                expect(whole.v).toBeGreaterThanOrEqual(lo);
                expect(whole.v).toBeLessThanOrEqual(hi);
              }
            });
          }
        },
      ),
    );
  });
});

describe("P3_bounds_and_types [P]", () => {
  it("rate in [0,100]∪null; n<=N<=count; counts reconcile", async () => {
    const { maxRows, maxCols } = params("P3_bounds_and_types");
    await fc.assert(
      fc.asyncProperty(dsAndSpec(maxRows, maxCols), async ({ ds, spec }) => {
        const dataset = ingestGen(ds, "p3");
        const grid = await gridOf(dataset, toSpec(spec, "p3"));
        const lookup = gridLookup(grid);
        const countIdx = grid.measures.findIndex((m) => m.kind === "count");
        for (const cells of lookup.values()) {
          grid.measures.forEach((m, mi) => {
            const cell = cells[mi];
            if (cell === null || cell === undefined) return;
            if (m.kind === "rate" || m.kind === "n_of_N") {
              if (cell.v !== null) {
                expect(cell.v).toBeGreaterThanOrEqual(0);
                expect(cell.v).toBeLessThanOrEqual(100);
              }
            }
            if (m.kind === "n_of_N") {
              const n = cell.n ?? 0;
              const N = cell.N ?? 0;
              expect(n).toBeLessThanOrEqual(N);
              if (countIdx >= 0) {
                const countCell = cells[countIdx];
                expect(N).toBeLessThanOrEqual(countCell?.v ?? 0);
              }
            }
          });
        }
        if (countIdx >= 0) {
          const filtered = applyFilterRows(ds.rows, spec.filters).length;
          expect(grid.totals.grand[countIdx]?.v).toBe(filtered);
          if (grid.rowPaths.length && grid.colPaths.length) {
            let leafSum = 0;
            for (const row of grid.cells) {
              for (const cellList of row) {
                leafSum += (cellList[countIdx]?.v as number | null) ?? 0;
              }
            }
            expect(leafSum).toBe(filtered);
          }
        }
      }),
    );
  });
});

describe("P4_irrelevant_column_invariance [P]", () => {
  it("adding an unreferenced column changes nothing", async () => {
    const { maxRows, maxCols } = params("P4_irrelevant_column_invariance");
    await fc.assert(
      fc.asyncProperty(
        dsAndSpec(maxRows, maxCols - 1),
        fc.integer({ min: -100, max: 100 }),
        async ({ ds, spec }, extraVal) => {
          const withExtra: GenDataset = {
            columns: [...ds.columns, { name: "zz_extra", kind: "integer" }],
            rows: ds.rows.map((r) => ({ ...r, zz_extra: extraVal })),
          };
          const g1 = await gridOf(ingestGen(ds, "p4a"), toSpec(spec, "p4a"));
          const g2 = await gridOf(
            ingestGen(withExtra, "p4b"),
            toSpec(spec, "p4b"),
          );
          expect(compareGrids(g1, g2)).toEqual([]);
        },
      ),
    );
  });
});

describe("P5_filter_consistency [P]", () => {
  it("grid(filter) equals grid over the pre-filtered dataset", async () => {
    const { maxRows, maxCols } = params("P5_filter_consistency");
    await fc.assert(
      fc.asyncProperty(dsAndSpec(maxRows, maxCols), async ({ ds, spec }) => {
        fc.pre(spec.filters.length > 0);
        const pre = applyFilterRows(ds.rows, spec.filters);
        fc.pre(pre.length >= 1);
        const preDs: GenDataset = { ...ds, rows: pre };
        const dsF = ingestGen(ds, "p5a");
        const dsPre = ingestGen(preDs, "p5b");
        const typesOf = (d: Dataset) =>
          JSON.stringify(d.columns.map((c) => [c.name, c.type]));
        fc.pre(typesOf(dsF) === typesOf(dsPre));
        const g1 = await gridOf(dsF, toSpec(spec, "p5a"));
        const g2 = await gridOf(dsPre, {
          ...toSpec(spec, "p5b"),
          filters: [],
        });
        expect(compareGrids(g1, g2)).toEqual([]);
      }),
    );
  });
});

describe("P6_input_immutability [P]", () => {
  it("ingestion and adapter never mutate inputs", async () => {
    const { maxRows, maxCols } = params("P6_input_immutability");
    await fc.assert(
      fc.asyncProperty(dsAndSpec(maxRows, maxCols), async ({ ds, spec }) => {
        const text = datasetToJson(ds);
        const parsed = JSON.parse(text) as unknown;
        const snapshotRows = JSON.stringify(parsed);
        const source = { kind: "json" as const, name: "p6", text };
        const dataset = unwrap(ingest(source));
        const pivotSpec = toSpec(spec, "p6");
        const snapshotSpec = JSON.stringify(pivotSpec);
        const snapshotDataset = JSON.stringify(dataset);
        const table = await tableFromDataset(dataset);
        // immutability must hold whether or not the call succeeds
        await runSpec(table, pivotSpec, {
          datasetHash: datasetHash(dataset),
          rows: dataset.rows,
        }).catch(() => undefined);
        expect(JSON.stringify(parsed)).toBe(snapshotRows);
        expect(JSON.stringify(pivotSpec)).toBe(snapshotSpec);
        expect(JSON.stringify(dataset)).toBe(snapshotDataset);
      }),
    );
  });
});

describe("P7_yesno_invariance [P]", () => {
  it("detection and rate100 mapping invariant to casing/whitespace", () => {
    const { maxRows } = params("P7_yesno_invariance");
    const messyYes = fc.constantFrom("Yes", "YES", "yes", " yEs ", "\tYES ");
    const messyNo = fc.constantFrom("No", "NO", "no", " nO ", " NO\t");
    fc.assert(
      fc.property(
        fc.array(
          fc.oneof(
            { weight: 4, arbitrary: messyYes },
            { weight: 4, arbitrary: messyNo },
            { weight: 2, arbitrary: fc.constant(null) },
          ),
          { minLength: 1, maxLength: maxRows },
        ),
        (values) => {
          fc.pre(values.some((v) => v !== null));
          const clean = values.map((v) =>
            v === null ? null : v.trim().toLowerCase() === "yes" ? "Yes" : "No",
          );
          const mk = (vals: readonly (string | null)[], name: string) =>
            unwrap(
              ingest({
                kind: "json",
                name,
                text: JSON.stringify(vals.map((out) => ({ g: "x", out }))),
              }),
            );
          // detection is invariant to casing/whitespace
          const messy = mk(values, "p7a");
          const cleanDs = mk(clean, "p7b");
          expect(messy.columns.find((c) => c.name === "out")?.yesno).toBe(true);
          expect(cleanDs.columns.find((c) => c.name === "out")?.yesno).toBe(
            true,
          );
          // the S-3 mapping is invariant value-by-value
          for (let i = 0; i < values.length; i++) {
            const raw = values[i] ?? null;
            const norm = clean[i] ?? null;
            expect(rate100Value(raw)).toBe(rate100Value(norm));
            expect(yes01Value(raw)).toBe(yes01Value(norm));
          }
          // ...and maps exactly per SPEC 2.3
          for (const v of clean) {
            const want = v === null ? null : v === "Yes" ? 100 : 0;
            expect(rate100Value(v)).toBe(want);
          }
        },
      ),
    );
  });
});

describe("P8_permalink_roundtrip [P]", () => {
  it("spec -> permalink -> spec identity (incl. unicode names)", () => {
    const nameArb = fc.oneof(
      fc.constantFrom("plain", "with space", "colon: name", 'quo"te', "émü→", "日本語"),
      fc.string({ minLength: 1, maxLength: 12 }),
    );
    fc.assert(
      fc.property(
        fc.record({
          dataset: fc.string({ minLength: 1, maxLength: 16 }),
          groupBy: fc.array(nameArb, { maxLength: 3 }),
          splitBy: fc.array(nameArb, { maxLength: 2 }),
          column: nameArb,
          hash: fc
            .array(fc.constantFrom(..."0123456789abcdef".split("")), {
              minLength: 8,
              maxLength: 16,
            })
            .map((chars) => chars.join("")),
        }),
        ({ dataset, groupBy, splitBy, column, hash }) => {
          const spec: PivotSpec = {
            schema: "ism.pivot.spec/1",
            dataset,
            groupBy,
            splitBy,
            measures: [{ kind: "count" }, { kind: "rate", column }],
            filters: [{ column, op: "==", value: "Yes" }],
            track: "report",
          };
          const link = specToPermalink({ spec, datasetHash: hash });
          const back = unwrap(permalinkToSpec(link));
          expect(back.spec).toEqual(spec);
          expect(back.datasetHash).toBe(hash);
        },
      ),
    );
  });
});

describe("cases.yaml P coverage", () => {
  it("every Tier P case has an implementation here", () => {
    const implemented = [
      "P1_row_order_invariance",
      "P2_concat_additivity",
      "P3_bounds_and_types",
      "P4_irrelevant_column_invariance",
      "P5_filter_consistency",
      "P6_input_immutability",
      "P7_yesno_invariance",
      "P8_permalink_roundtrip",
    ];
    expect(pCases.map((c) => c.id).sort()).toEqual([...implemented].sort());
  });
});
