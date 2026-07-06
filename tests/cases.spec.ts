// Materializes spec/cases.yaml into first-class Vitest cases (BUILD_PLAN 1.4).
// This file owns: Tier A (except A6 — components project) and Tier B unit
// cases (B1, B2). Tier P lives in tests/properties/props.spec.ts; slow-marked
// cases live in tests/slow/cases-slow.spec.ts.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  ENGINE_VERSION,
  datasetHash,
  canonicalSpecJson,
  ingest,
  isErr,
  runSpec,
  specHash,
  unwrap,
  validateSpec,
  type Dataset,
  type GridModel,
  type PivotSpec,
  type StructuredError,
  type Result,
} from "@icebergsim/pivot-core";
import {
  ROOT,
  fixtureText,
  hasMark,
  isSlow,
  loadCases,
  loadGolden,
  toPivotSpec,
  type CaseYaml,
} from "./setup/cases.js";
import { specTitle } from "@icebergsim/pivot-core";
import { compareGridToGolden } from "./setup/compare.js";
import { tableFromDataset } from "./setup/engine.js";
import { assertInline } from "./setup/inline.js";

const doc = loadCases();
const TOL = doc.defaults.tolerance;
const handled = new Set<string>();

function sourceKind(name: string): "csv" | "json" {
  return name.endsWith(".json") ? "json" : "csv";
}

function ingestFixture(name: string): Dataset {
  return unwrap(
    ingest({ kind: sourceKind(name), name, text: fixtureText(name) }),
  );
}

async function gridForCase(c: CaseYaml, dataset: Dataset): Promise<GridModel> {
  const spec = toPivotSpec(c.spec as NonNullable<typeof c.spec>, dataset.name);
  const table = await tableFromDataset(dataset);
  const result = await runSpec(table, spec, {
    datasetHash: datasetHash(dataset),
    rows: dataset.rows,
  });
  return unwrap(result);
}

function expectErr(
  result: Result<unknown, StructuredError>,
  c: CaseYaml,
): void {
  expect(result.ok).toBe(false);
  if (!result.ok) {
    expect(result.error.code).toBe(c.expect?.error);
    if (c.expect?.field !== undefined) {
      expect(result.error.field).toBe(c.expect.field);
    }
  }
}

function registerTierA(c: CaseYaml): void {
  if (c.id === "A1_worked8_report" || c.id === "A2_worked12_multilevel") {
    it("matches the hand-verified inline values (real engine)", async () => {
      const grid = await gridForCase(c, ingestFixture(c.fixture as string));
      expect(assertInline(grid, c, TOL)).toEqual([]);
    });
    it("matches the frozen oracle golden", async () => {
      const grid = await gridForCase(c, ingestFixture(c.fixture as string));
      const golden = loadGolden(c.golden as string);
      expect(compareGridToGolden(grid, golden, TOL)).toEqual([]);
    });
    return;
  }

  if (c.id === "A3_messy_ingest") {
    it("produces the exact expected schema", () => {
      const ds = ingestFixture(c.fixture as string);
      expect(ds.rows).toBe(c.expect?.rows);
      const got = ds.columns.map((col) => ({
        name: col.name,
        type: col.type,
        yesno: col.yesno,
        nulls: col.nulls,
      }));
      expect(got).toEqual(c.expect?.columns);
      const warnings = ds.warnings.map((w) => ({
        column: w.column,
        code: w.code,
      }));
      expect(warnings).toEqual(c.expect?.warnings);
    });
    return;
  }

  if (c.id === "A4_spec_roundtrip_hashing") {
    const spec = toPivotSpec(c.spec as NonNullable<typeof c.spec>, "worked8");
    it("PivotSpec -> JSON -> PivotSpec identity", () => {
      const back = JSON.parse(JSON.stringify(spec)) as PivotSpec;
      expect(back).toEqual(spec);
      expect(specHash(back)).toBe(specHash(spec));
    });
    it("specHash is key-order independent", () => {
      const shuffled = JSON.parse(
        JSON.stringify({
          track: spec.track,
          splitBy: spec.splitBy,
          schema: spec.schema,
          measures: spec.measures,
          groupBy: spec.groupBy,
          filters: spec.filters,
          dataset: spec.dataset,
        }),
      ) as PivotSpec;
      expect(canonicalSpecJson(shuffled)).toBe(canonicalSpecJson(spec));
      expect(specHash(shuffled)).toBe(specHash(spec));
    });
    it("datasetHash is stable across load mechanism", () => {
      const fromCsv = ingestFixture(c.fixture as string);
      const fromJson = ingestFixture(c.fixture_alt as string);
      expect(datasetHash(fromJson)).toBe(datasetHash(fromCsv));
    });
    return;
  }

  if (c.id.startsWith("A5_")) {
    it(`yields Err ${String(c.expect?.error)} as a value`, async () => {
      if (c.id === "A5_bad_spec_unknown_column" || c.id === "A5_bad_spec_rate_non_yesno") {
        const ds = ingestFixture(c.fixture as string);
        const spec = toPivotSpec(c.spec as NonNullable<typeof c.spec>, ds.name);
        expectErr(validateSpec(spec, ds), c);
        return;
      }
      if (c.id === "A5_engine_error") {
        const ds = ingestFixture(c.fixture as string);
        const table = await tableFromDataset(ds);
        await table.delete();
        const spec: PivotSpec = {
          schema: "ism.pivot.spec/1",
          dataset: ds.name,
          groupBy: ["clinic"],
          splitBy: [],
          measures: [{ kind: "count" }],
          filters: [],
          track: "report",
        };
        expectErr(
          await runSpec(table, spec, { datasetHash: "x", rows: ds.rows }),
          c,
        );
        return;
      }
      if (c.id === "A5_too_large") {
        const name = c.fixture as string;
        expectErr(
          ingest(
            { kind: "csv", name, text: fixtureText(name) },
            { rowsMax: c.params?.["rowsMax"] as number },
          ),
          c,
        );
        return;
      }
      if (c.id === "A5_duplicate_columns") {
        const name = c.fixture as string;
        expectErr(ingest({ kind: "csv", name, text: fixtureText(name) }), c);
        return;
      }
      if (c.id === "A5_unsupported_format") {
        expectErr(
          ingest({
            kind: "parquet" as never,
            name: c.input_name as string,
            text: "",
          }),
          c,
        );
        return;
      }
      // A5_parse_error / A5_empty_data / A5_no_columns
      const result = ingest({
        kind: (c.input_kind ?? "csv") as "csv",
        name: "inline.csv",
        text: c.input_text as string,
      });
      expectErr(result, c);
      if (c.id === "A5_parse_error" && isErr(result)) {
        expect(result.error.row).toBeDefined();
      }
    });
    return;
  }

  if (c.id === "A7_engine_identity") {
    it("pinned engine version everywhere; lockfile drift fails", async () => {
      expect(ENGINE_VERSION).toBe(c.engine);
      const lock = JSON.parse(
        readFileSync(path.join(ROOT, "package-lock.json"), "utf-8"),
      ) as {
        packages: Record<string, { version?: string }>;
      };
      const locked = lock.packages["node_modules/@finos/perspective"]?.version;
      expect(`@finos/perspective@${String(locked)}`).toBe(ENGINE_VERSION);

      const ds = ingestFixture("worked8.csv");
      const table = await tableFromDataset(ds);
      const grid = unwrap(
        await runSpec(
          table,
          {
            schema: "ism.pivot.spec/1",
            dataset: ds.name,
            groupBy: ["clinic"],
            splitBy: [],
            measures: [{ kind: "count" }],
            filters: [],
            track: "report",
          },
          { datasetHash: datasetHash(ds), rows: ds.rows },
        ),
      );
      expect(grid.meta.engine).toBe(ENGINE_VERSION);
    });
    return;
  }

  if (c.id === "A8_anc_integrity") {
    it("bundled ANC data is intact (sha256, shape, columns, yesno)", () => {
      const gz = readFileSync(path.join(ROOT, c.file as string));
      const sha = createHash("sha256").update(gz).digest("hex");
      expect(sha).toBe(c.expect?.sha256);
      const text = gunzipSync(gz).toString("utf-8");
      const ds = unwrap(ingest({ kind: "csv", name: "anc.csv", text }));
      expect(ds.rows).toBe(c.expect?.rows);
      expect(ds.columns.length).toBe(c.expect?.cols);
      expect(ds.columns.map((col) => col.name)).toEqual(c.expect?.columns);
      const yesno = ds.columns
        .filter((col) => col.yesno)
        .map((col) => col.name);
      for (const name of c.expect?.yesno_columns ?? []) {
        expect(yesno).toContain(name);
      }
    });
    return;
  }

  throw new Error(`no executor for Tier A case ${c.id}`);
}

function registerTierL(c: CaseYaml): void {
  if (c.id === "L1_spec_title") {
    for (const t of c.titles ?? []) {
      it(`${t.name}: specTitle emits the canonical string`, () => {
        expect(specTitle(toPivotSpec(t.spec, "t"))).toBe(t.expect);
      });
    }
    return;
  }
  throw new Error(`no executor for Tier L case ${c.id}`);
}

function registerTierB(c: CaseYaml): void {
  if (c.golden && c.spec) {
    it("matches the frozen oracle golden (real engine)", async () => {
      const grid = await gridForCase(c, ingestFixture(c.fixture as string));
      expect(compareGridToGolden(grid, loadGolden(c.golden as string), TOL)).toEqual([]);
    });
    return;
  }
  if (c.id === "B2_synth5k_differential") {
    const specs = JSON.parse(
      readFileSync(
        path.join(ROOT, "spec/goldens", c.specs_file as string),
        "utf-8",
      ),
    ) as (CaseYaml["spec"] & { id: string })[];
    for (const s of specs) {
      it(`${s.id} matches its golden`, async () => {
        const ds = ingestFixture(c.fixture as string);
        const spec = toPivotSpec(s, ds.name);
        const table = await tableFromDataset(ds);
        const grid = unwrap(
          await runSpec(table, spec, {
            datasetHash: datasetHash(ds),
            rows: ds.rows,
          }),
        );
        expect(
          compareGridToGolden(grid, loadGolden(`${s.id}.json`), TOL),
        ).toEqual([]);
      });
    }
    return;
  }
  throw new Error(`no executor for Tier B case ${c.id}`);
}

// components-marked cases run in tests/components (jsdom); e2e-marked cases
// run in Playwright (e2e/); slow-marked in tests/slow; Tier P in properties.
function runsElsewhere(c: CaseYaml): boolean {
  return (
    c.tier === "P" ||
    isSlow(c) ||
    hasMark(c, "components") ||
    hasMark(c, "e2e") ||
    c.id === "A6_null_rendering"
  );
}

for (const c of doc.cases) {
  if (runsElsewhere(c)) continue;
  handled.add(c.id);
  describe(`${c.id} [${c.tier}]`, () => {
    if (c.tier === "A") registerTierA(c);
    else if (c.tier === "L") registerTierL(c);
    else registerTierB(c);
  });
}

describe("cases.yaml coverage", () => {
  it("every case is materialized in some project", () => {
    const elsewhere = doc.cases.filter(runsElsewhere).map((c) => c.id);
    const all = doc.cases.map((c) => c.id);
    expect([...handled, ...elsewhere].sort()).toEqual([...all].sort());
  });
});
