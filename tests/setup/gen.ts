// fast-check generators for Tier P (BUILD_PLAN 3.2): small random datasets
// (≤ 60 rows, ≤ 5 columns, mixed types, controlled null rates) + valid specs.
import fc from "fast-check";
import type { Filter, Measure } from "@icebergsim/pivot-core";

export type GenColumnKind = "category" | "integer" | "float" | "yesno";

export interface GenColumn {
  readonly name: string;
  readonly kind: GenColumnKind;
}

export interface GenDataset {
  readonly columns: readonly GenColumn[];
  readonly rows: readonly Readonly<Record<string, unknown>>[];
}

export interface GenSpecParts {
  readonly groupBy: readonly string[];
  readonly splitBy: readonly string[];
  readonly measures: readonly Measure[];
  readonly filters: readonly Filter[];
}

const CATEGORIES = ["alpha", "beta", "gamma", "delta"];

function valueArb(kind: GenColumnKind, nullRate: number): fc.Arbitrary<unknown> {
  const base: fc.Arbitrary<unknown> =
    kind === "category"
      ? fc.constantFrom(...CATEGORIES)
      : kind === "integer"
        ? fc.integer({ min: -50, max: 50 })
        : kind === "float"
          ? fc
              .integer({ min: -4000, max: 4000 })
              .map((n) => n / 16) // exact binary fractions; no float noise
          : fc.constantFrom("Yes", "No");
  return fc.oneof(
    { weight: Math.round(nullRate * 10), arbitrary: fc.constant(null) },
    { weight: 10 - Math.round(nullRate * 10), arbitrary: base },
  );
}

export function datasetArb(
  maxRows: number,
  maxCols: number,
): fc.Arbitrary<GenDataset> {
  return fc
    .record({
      kinds: fc.array(
        fc.constantFrom(
          "category",
          "integer",
          "float",
          "yesno",
        ) as fc.Arbitrary<GenColumnKind>,
        { minLength: 1, maxLength: Math.max(1, maxCols - 2) },
      ),
      nullRate: fc.constantFrom(0, 0.1, 0.3),
      nRows: fc.integer({ min: 1, max: maxRows }),
      seedRows: fc.infiniteStream(fc.nat()),
    })
    .chain(({ kinds, nullRate, nRows }) => {
      // always include one category + one yesno column so specs are buildable
      const allKinds = (
        ["category", "yesno", ...kinds] as GenColumnKind[]
      ).slice(0, maxCols);
      const columns: GenColumn[] = allKinds.map((kind, i) => ({
        name: `c${i}_${kind}`,
        kind,
      }));
      const rowArb = fc.record(
        Object.fromEntries(
          columns.map((c) => [c.name, valueArb(c.kind, nullRate)]),
        ),
      );
      return fc
        .array(rowArb, { minLength: nRows, maxLength: nRows })
        .map((rows) => ({ columns, rows }));
    });
}

export function specArb(ds: GenDataset): fc.Arbitrary<GenSpecParts> {
  const cats = ds.columns.filter(
    (c) => c.kind === "category" || c.kind === "yesno",
  );
  const nums = ds.columns.filter(
    (c) => c.kind === "integer" || c.kind === "float",
  );
  const yesnos = ds.columns.filter((c) => c.kind === "yesno");

  const groupByArb = fc
    .subarray(
      cats.map((c) => c.name),
      { minLength: 0, maxLength: 2 },
    )
    .map((a) => [...a]);

  const measureArb: fc.Arbitrary<Measure> = fc.oneof(
    fc.constant<Measure>({ kind: "count" }),
    ...(yesnos.length
      ? [
          fc.constantFrom(...yesnos.map((c) => c.name)).map(
            (column): Measure => ({ kind: "rate", column }),
          ),
          fc.constantFrom(...yesnos.map((c) => c.name)).map(
            (column): Measure => ({ kind: "n_of_N", column }),
          ),
        ]
      : []),
    ...(nums.length
      ? [
          fc
            .record({
              column: fc.constantFrom(...nums.map((c) => c.name)),
              agg: fc.constantFrom(
                "sum" as const,
                "avg" as const,
                "min" as const,
                "max" as const,
              ),
            })
            .map(
              ({ column, agg }): Measure => ({ kind: "agg", column, agg }),
            ),
        ]
      : []),
  );

  const filterArb: fc.Arbitrary<Filter> = fc.oneof(
    fc
      .constantFrom(...cats.map((c) => c.name))
      .chain((column) =>
        fc
          .constantFrom(...CATEGORIES, "Yes", "No")
          .map((value): Filter => ({ column, op: "==", value })),
      ),
    ...(nums.length
      ? [
          fc
            .record({
              column: fc.constantFrom(...nums.map((c) => c.name)),
              value: fc.integer({ min: -20, max: 20 }),
              op: fc.constantFrom(">" as const, "<=" as const),
            })
            .map(({ column, value, op }): Filter => ({ column, op, value })),
        ]
      : []),
    fc
      .constantFrom(...ds.columns.map((c) => c.name))
      .map((column): Filter => ({ column, op: "is not null" })),
  );

  return fc
    .record({
      groupBy: groupByArb,
      measures: fc.array(measureArb, { minLength: 1, maxLength: 3 }),
      filters: fc.array(filterArb, { minLength: 0, maxLength: 1 }),
      splitPick: fc.nat(),
      useSplit: fc.boolean(),
    })
    .map(({ groupBy, measures, filters, splitPick, useSplit }) => {
      const remaining = cats
        .map((c) => c.name)
        .filter((n) => !groupBy.includes(n));
      const splitBy =
        useSplit && remaining.length
          ? [remaining[splitPick % remaining.length] as string]
          : [];
      return { groupBy, splitBy, measures, filters };
    });
}

/** JSON array-of-objects source text for ingest(). */
export function datasetToJson(ds: GenDataset): string {
  return JSON.stringify(ds.rows);
}
