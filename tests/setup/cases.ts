// Loader for spec/cases.yaml — the canonical case list (BUILD_PLAN 3.4).
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { load } from "js-yaml";
import type { Filter, Measure, PivotSpec } from "@icebergsim/pivot-core";

export const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);

export interface CaseSpecYaml {
  readonly groupBy: readonly string[];
  readonly splitBy: readonly string[];
  readonly measures: readonly Measure[];
  readonly filters: readonly Filter[];
}

export interface TitleCaseYaml {
  readonly name: string;
  readonly spec: CaseSpecYaml;
  readonly expect: string;
  readonly expect_title?: string;
}

export interface CaseYaml {
  readonly id: string;
  readonly tier: "A" | "P" | "B" | "L";
  readonly description: string;
  readonly marks?: readonly string[];
  readonly titles?: readonly TitleCaseYaml[];
  readonly legends?: readonly TitleCaseYaml[];
  readonly provisional?: boolean;
  readonly fixture?: string;
  readonly fixture_alt?: string;
  readonly file?: string;
  readonly input_text?: string;
  readonly input_kind?: string;
  readonly input_name?: string;
  readonly method?: string;
  readonly engine?: string;
  readonly params?: Readonly<Record<string, number>>;
  readonly spec?: CaseSpecYaml;
  readonly golden?: string;
  readonly specs_file?: string;
  readonly golden_prefix?: string;
  readonly budgets?: Readonly<Record<string, number>>;
  readonly expect?: {
    readonly rows?: number;
    readonly cols?: number;
    readonly error?: string;
    readonly field?: string;
    readonly sha256?: string;
    readonly columns?: readonly unknown[];
    readonly yesno_columns?: readonly string[];
    readonly warnings?: readonly { column: string; code: string }[];
    readonly cells?: Readonly<Record<string, Record<string, number | null>>>;
    readonly row_totals?: Readonly<Record<string, Record<string, number | null>>>;
    readonly col_totals?: Readonly<Record<string, Record<string, number | null>>>;
    readonly subtotal_cells?: Readonly<Record<string, Record<string, number | null>>>;
    readonly subtotal_totals?: Readonly<Record<string, Record<string, number | null>>>;
    readonly grand?: Readonly<Record<string, number | null>>;
  };
}

export interface CasesDoc {
  readonly schema: string;
  readonly defaults: { readonly tolerance: number };
  readonly cases: readonly CaseYaml[];
}

export function loadCases(): CasesDoc {
  const text = readFileSync(path.join(ROOT, "spec/cases.yaml"), "utf-8");
  return load(text) as CasesDoc;
}

export function fixturePath(name: string): string {
  return path.join(ROOT, "spec/fixtures", name);
}

export function fixtureText(name: string): string {
  return readFileSync(fixturePath(name), "utf-8");
}

export function loadGolden(name: string): GoldenGrid {
  const text = readFileSync(path.join(ROOT, "spec/goldens", name), "utf-8");
  return JSON.parse(text) as GoldenGrid;
}

export function hasMark(c: CaseYaml, mark: string): boolean {
  return (c.marks ?? []).includes(mark);
}

export function isSlow(c: CaseYaml): boolean {
  return hasMark(c, "slow");
}

/** Fill the non-semantic PivotSpec fields for a yaml case spec. */
export function toPivotSpec(spec: CaseSpecYaml, dataset: string): PivotSpec {
  return {
    schema: "ism.pivot.spec/1",
    dataset,
    groupBy: spec.groupBy,
    splitBy: spec.splitBy,
    measures: spec.measures,
    filters: spec.filters,
    track: "report",
  };
}

// -------------------------------------------------------------- golden shape

export interface GoldenCell {
  readonly v: number | null;
  readonly n?: number;
  readonly N?: number;
}

export interface GoldenGrid {
  readonly schema: string;
  readonly case: string;
  readonly dataset: string;
  readonly rows: number;
  readonly rowDims: readonly string[];
  readonly colDims: readonly string[];
  readonly measures: readonly { id: string; kind: string }[];
  readonly rowPaths: readonly (string | null)[][];
  readonly colPaths: readonly (string | null)[][];
  readonly cells: readonly (readonly (readonly GoldenCell[])[])[];
  readonly totals: {
    readonly row: readonly (readonly GoldenCell[])[];
    readonly col: readonly (readonly GoldenCell[])[];
    readonly grand: readonly GoldenCell[];
  };
  readonly subtotals: readonly {
    readonly path: readonly (string | null)[];
    readonly cells: readonly (readonly GoldenCell[])[];
    readonly total: readonly GoldenCell[];
  }[];
}
