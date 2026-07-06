// Slow-marked cases from spec/cases.yaml: B3 ANC differentials, B4 perf
// budgets (provisional until first CI measurement), B5 view lifecycle.
import { readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  datasetHash,
  ingest,
  runSpec,
  unwrap,
  type Dataset,
} from "@icebergsim/pivot-core";
import {
  ROOT,
  fixtureText,
  isSlow,
  loadCases,
  loadGolden,
  toPivotSpec,
  type CaseYaml,
} from "../setup/cases.js";
import { compareGridToGolden } from "../setup/compare.js";
import { tableFromDataset } from "../setup/engine.js";

const doc = loadCases();
const TOL = doc.defaults.tolerance;
const slowCases = doc.cases.filter(isSlow);
const handled = new Set<string>();

let ancCache: Dataset | null = null;
function ancDataset(file: string): Dataset {
  if (!ancCache) {
    const gz = readFileSync(path.join(ROOT, file));
    const text = gunzipSync(gz).toString("utf-8");
    ancCache = unwrap(ingest({ kind: "csv", name: "anc.csv", text }));
  }
  return ancCache;
}

function registerB3(c: CaseYaml): void {
  it("matches the frozen oracle golden on the full ANC data", async () => {
    const ds = ancDataset(c.file as string);
    const spec = toPivotSpec(c.spec as NonNullable<typeof c.spec>, ds.name);
    const table = await tableFromDataset(ds);
    const grid = unwrap(
      await runSpec(table, spec, {
        datasetHash: datasetHash(ds),
        rows: ds.rows,
      }),
    );
    expect(compareGridToGolden(grid, loadGolden(c.golden as string), TOL)).toEqual([]);
  });
}

function registerB4(c: CaseYaml): void {
  it("ANC load + first view within budget (provisional)", async () => {
    const budgetLoad = c.budgets?.["anc_load_ms"] as number;
    const budgetView = c.budgets?.["report_view_ms"] as number;

    const t0 = performance.now();
    const gz = readFileSync(
      path.join(ROOT, "apps/explorer/public/data/anc.csv.gz"),
    );
    const text = gunzipSync(gz).toString("utf-8");
    const ds = unwrap(ingest({ kind: "csv", name: "anc.csv", text }));
    const table = await tableFromDataset(ds);
    await (table as unknown as { size(): Promise<number> }).size();
    const loadMs = performance.now() - t0;
    expect(loadMs).toBeLessThan(budgetLoad);

    const r1 = doc.cases.find((x) => x.id === "B3_anc_r1_proteinuria_first");
    const spec = toPivotSpec(
      (r1 as CaseYaml).spec as NonNullable<CaseYaml["spec"]>,
      ds.name,
    );
    const t1 = performance.now();
    unwrap(
      await runSpec(table, spec, {
        datasetHash: datasetHash(ds),
        rows: ds.rows,
      }),
    );
    const viewMs = performance.now() - t1;
    expect(viewMs).toBeLessThan(budgetView);
  });
}

function registerB5(c: CaseYaml): void {
  it("create/dispose views returns live-view count to baseline", async () => {
    // The 3.8.0 engine exposes no view census (ENGINE_NOTES.md), so the
    // live-view count is tracked at the Table boundary: every view() must be
    // matched by a delete() once the adapter is done.
    const name = c.fixture as string;
    const ds = unwrap(ingest({ kind: "csv", name, text: fixtureText(name) }));
    const table = await tableFromDataset(ds);
    const iterations = c.params?.["iterations"] ?? 100;

    let live = 0;
    let created = 0;
    const rawView = table.view.bind(table);
    const counting = new Proxy(table, {
      get(target, prop, receiver) {
        if (prop === "view") {
          return async (cfg?: object) => {
            const view = await rawView(cfg);
            live += 1;
            created += 1;
            const rawDelete = view.delete.bind(view);
            return new Proxy(view, {
              get(vt, vprop, vrecv) {
                if (vprop === "delete") {
                  return async () => {
                    live -= 1;
                    return rawDelete();
                  };
                }
                return Reflect.get(vt, vprop, vrecv) as unknown;
              },
            });
          };
        }
        return Reflect.get(target, prop, receiver) as unknown;
      },
    });

    const spec = toPivotSpec(
      {
        groupBy: ["clinic"],
        splitBy: ["step"],
        measures: [{ kind: "count" }, { kind: "rate", column: "out" }],
        filters: [],
      },
      ds.name,
    );
    const baseline = live;
    for (let i = 0; i < iterations; i++) {
      unwrap(
        await runSpec(counting, spec, {
          datasetHash: datasetHash(ds),
          rows: ds.rows,
        }),
      );
    }
    expect(created).toBeGreaterThanOrEqual(iterations);
    expect(live).toBe(baseline);
  });
}

for (const c of slowCases) {
  handled.add(c.id);
  describe(`${c.id} [${c.tier}${c.provisional ? ", provisional" : ""}]`, () => {
    if (c.id.startsWith("B3_")) registerB3(c);
    else if (c.id === "B4_perf_budgets") registerB4(c);
    else if (c.id === "B5_view_lifecycle") registerB5(c);
    else throw new Error(`no slow executor for ${c.id}`);
  });
}

describe("cases.yaml slow coverage", () => {
  it("every slow case is materialized", () => {
    expect([...handled].sort()).toEqual(slowCases.map((x) => x.id).sort());
  });
});
