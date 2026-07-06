// Branch-coverage companions to the canonical cases: exercise every SPEC 2.1
// / 2.2 / 2.7 / 2.9 path that the Tier-A fixtures don't reach. These are
// regression tests, not spec — cases.yaml stays canonical.
import { describe, expect, it } from "vitest";
import {
  buildManifest,
  canonicalJson,
  datasetHash,
  ingest,
  isErr,
  isOk,
  permalinkToSpec,
  rate100Value,
  sha256Hex,
  specToPermalink,
  unwrap,
  validateSpec,
  yes01Value,
  type Dataset,
  type PivotSpec,
} from "@icebergsim/pivot-core";

const okSpec = (over: Partial<PivotSpec>): PivotSpec => ({
  schema: "ism.pivot.spec/1",
  dataset: "d",
  groupBy: [],
  splitBy: [],
  measures: [{ kind: "count" }],
  filters: [],
  track: "report",
  ...over,
});

function ds(text: string, kind: "csv" | "json" = "json"): Dataset {
  return unwrap(ingest({ kind, name: `t.${kind}`, text }));
}

describe("json ingestion variants", () => {
  it("parses column-oriented JSON", () => {
    const d = ds(`{"a": [1, 2, null], "b": ["x", "NA", "z"]}`);
    expect(d.rows).toBe(3);
    expect(d.columns[0]?.type).toBe("integer");
    expect(d.columns[0]?.nulls).toBe(1);
    expect(d.columns[1]?.values).toEqual(["x", null, "z"]);
  });
  it("rejects mismatched column lengths", () => {
    const r = ingest({ kind: "json", name: "t", text: `{"a": [1], "b": []}` });
    expect(isErr(r) && r.error.code).toBe("E_PARSE");
  });
  it("rejects nested values with row/column context", () => {
    const r = ingest({
      kind: "json",
      name: "t",
      text: `[{"a": {"nested": true}}]`,
    });
    expect(isErr(r) && r.error.code).toBe("E_PARSE");
  });
  it("rejects non-object array items and non-JSON text", () => {
    expect(
      isErr(ingest({ kind: "json", name: "t", text: `[1, 2]` })),
    ).toBe(true);
    expect(isErr(ingest({ kind: "json", name: "t", text: `not json` }))).toBe(
      true,
    );
    expect(isErr(ingest({ kind: "json", name: "t", text: `"scalar"` }))).toBe(
      true,
    );
    expect(
      isErr(ingest({ kind: "json", name: "t", text: `{"a": 1}` })),
    ).toBe(true);
  });
  it("unions object keys and fills gaps with null", () => {
    const d = ds(`[{"a": 1}, {"b": "x"}]`);
    expect(d.columns.map((c) => c.name)).toEqual(["a", "b"]);
    expect(d.columns[0]?.values).toEqual([1, null]);
    expect(d.columns[1]?.values).toEqual([null, "x"]);
  });
  it("JSON floats and mixed numerics infer float; booleans infer boolean", () => {
    const d = ds(`[{"f": 1.5, "b": true}, {"f": 2, "b": null}]`);
    expect(d.columns[0]?.type).toBe("float");
    expect(d.columns[1]?.type).toBe("boolean");
  });
});

describe("csv edges", () => {
  it("pads short rows and ignores extra cells", () => {
    const d = ds("a,b\n1\n2,3,extra\n", "csv");
    expect(d.rows).toBe(2);
    expect(d.columns[1]?.type).toBe("integer");
    expect(d.columns[1]?.values).toEqual([null, 3]);
  });
  it("boolean and datetime inference from strings", () => {
    const d = ds("flag,at\ntrue,2024-01-02T10:00:00Z\nFALSE,\n", "csv");
    expect(d.columns[0]?.type).toBe("boolean");
    expect(d.columns[0]?.values).toEqual([true, false]);
    expect(d.columns[1]?.type).toBe("datetime");
  });
  it("enforces maxBytes as E_TOO_LARGE", () => {
    const r = ingest(
      { kind: "csv", name: "t.csv", text: "a\n1\n" },
      { maxBytes: 2 },
    );
    expect(isErr(r) && r.error.code).toBe("E_TOO_LARGE");
  });
});

describe("validateSpec branches", () => {
  const base = ds(`[{"g": "x", "yn": "Yes", "v": 1}]`);
  it("accepts a valid spec", () => {
    expect(
      isOk(
        validateSpec(
          okSpec({
            groupBy: ["g"],
            measures: [
              { kind: "rate", column: "yn" },
              { kind: "agg", column: "v", agg: "sum" },
            ],
            filters: [{ column: "v", op: ">", value: 0 }],
          }),
          base,
        ),
      ),
    ).toBe(true);
  });
  it("rejects unknown splitBy column", () => {
    const r = validateSpec(okSpec({ splitBy: ["nope"] }), base);
    expect(isErr(r) && r.error.field).toBe("nope");
  });
  it("rejects empty measures", () => {
    const r = validateSpec(okSpec({ measures: [] }), base);
    expect(isErr(r) && r.error.field).toBe("measures");
  });
  it("rejects unknown measure column and unknown aggregator", () => {
    const r1 = validateSpec(
      okSpec({ measures: [{ kind: "agg", column: "zz", agg: "sum" }] }),
      base,
    );
    expect(isErr(r1) && r1.error.code).toBe("E_BAD_SPEC");
    const r2 = validateSpec(
      okSpec({
        measures: [
          { kind: "agg", column: "v", agg: "mode" as never },
        ],
      }),
      base,
    );
    expect(isErr(r2) && r2.error.field).toBe("mode");
  });
  it("rejects n_of_N on non-yesno and unknown filter column/op", () => {
    const r1 = validateSpec(
      okSpec({ measures: [{ kind: "n_of_N", column: "v" }] }),
      base,
    );
    expect(isErr(r1) && r1.error.field).toBe("v");
    const r2 = validateSpec(
      okSpec({ filters: [{ column: "zz", op: "==", value: 1 }] }),
      base,
    );
    expect(isErr(r2) && r2.error.field).toBe("zz");
    const r3 = validateSpec(
      okSpec({ filters: [{ column: "v", op: "~=" as never, value: 1 }] }),
      base,
    );
    expect(isErr(r3) && r3.error.code).toBe("E_BAD_SPEC");
  });
  it("rejects missing filter value and non-array in/not-in", () => {
    const r1 = validateSpec(okSpec({ filters: [{ column: "v", op: ">" }] }), base);
    expect(isErr(r1) && r1.error.field).toBe("v");
    const r2 = validateSpec(
      okSpec({ filters: [{ column: "v", op: "in", value: 1 }] }),
      base,
    );
    expect(isErr(r2) && r2.error.field).toBe("v");
    expect(
      isOk(
        validateSpec(
          okSpec({ filters: [{ column: "v", op: "is null" }] }),
          base,
        ),
      ),
    ).toBe(true);
  });
});

describe("manifest (SPEC 2.9)", () => {
  it("embeds hashes, shape, engine, and createdAt verbatim", () => {
    const dataset = ds(`[{"a": 1, "b": "Yes"}]`);
    const spec = okSpec({ groupBy: ["a"] });
    const m = buildManifest({
      dataset,
      spec,
      appVersion: "0.0.0-test",
      createdAt: "2026-07-06T00:00:00Z",
    });
    expect(m.schema).toBe("ism.pivot.manifest/1");
    expect(m.datasetHash).toBe(datasetHash(dataset));
    expect(m.rows).toBe(1);
    expect(m.cols).toBe(2);
    expect(m.engine).toBe("@finos/perspective@3.8.0");
    expect(m.spec).toEqual(spec);
    expect(m.createdAt).toBe("2026-07-06T00:00:00Z");
  });
});

describe("permalink error paths", () => {
  it("rejects malformed encodings and payload shapes", () => {
    for (const bad of [
      "#s=!!!not-base64url",
      "#s=A",
      "#s=", // empty -> not JSON
      `#s=${specToPermalink({ spec: okSpec({}), datasetHash: "h" }).slice(3, 10)}x`,
    ]) {
      const r = permalinkToSpec(bad);
      expect(isErr(r) && r.error.code).toBe("E_PARSE");
    }
    // valid base64url of a JSON without the right shape
    const wrongShape = Buffer.from(JSON.stringify({ nope: 1 })).toString(
      "base64url",
    );
    expect(isErr(permalinkToSpec(`#s=${wrongShape}`))).toBe(true);
  });
});

describe("result + rate + hash utilities", () => {
  it("unwrap throws on Err; isOk/isErr discriminate", () => {
    const e = permalinkToSpec("#s=!bad!");
    expect(isErr(e)).toBe(true);
    expect(isOk(e)).toBe(false);
    expect(() => unwrap(e)).toThrow(/unwrap of Err/);
  });
  it("rate100Value maps only yes/no; yes01Value scales", () => {
    expect(rate100Value("maybe")).toBe(null);
    expect(rate100Value(3)).toBe(null);
    expect(yes01Value(" YES ")).toBe(1);
    expect(yes01Value("no")).toBe(0);
    expect(yes01Value(null)).toBe(null);
  });
  it("canonicalJson sorts keys recursively and sha256 matches a known vector", () => {
    expect(canonicalJson({ b: [{ z: 1, a: 2 }], a: 1 })).toBe(
      '{"a":1,"b":[{"a":2,"z":1}]}',
    );
    expect(sha256Hex("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});
