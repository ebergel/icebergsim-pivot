// Phase 5 gate: viewer config ↔ PivotSpec mapping round-trips (SPEC 2.2).
// Since spec v1.1 every generated config also carries the auto-title
// (VIEWS 6.2.1) and the editing lock (VIEWS 6.2.2); both are generator
// artifacts and never round-trip back into the spec.
import { describe, expect, it } from "vitest";
import {
  specToViewerConfig,
  viewerConfigToSpec,
  type ViewerConfig,
} from "@icebergsim/pivot";
import { specTitle, type PivotSpec } from "@icebergsim/pivot-core";

const LOCKED = { edit_mode: "READ_ONLY" };

const E1: PivotSpec = {
  schema: "ism.pivot.spec/1",
  dataset: "anc",
  groupBy: ["Is First Visit", "Clinics"],
  splitBy: ["Steps"],
  measures: [{ kind: "rate", column: "Screening: Proteinuria" }],
  filters: [{ column: "Is First Visit", op: "==", value: "Yes" }],
  track: "explorer",
  plugin: "Heatmap",
};

const E2: PivotSpec = {
  schema: "ism.pivot.spec/1",
  dataset: "anc",
  groupBy: ["Is First Visit", "Clinics", "Screening: Proteinuria"],
  splitBy: ["Steps"],
  measures: [{ kind: "count" }],
  filters: [],
  track: "explorer",
  plugin: "Datagrid",
};

const AGG_SPEC: PivotSpec = {
  schema: "ism.pivot.spec/1",
  dataset: "anc",
  groupBy: ["Clinics"],
  splitBy: [],
  measures: [
    { kind: "count" },
    { kind: "agg", column: "Steps", agg: "avg" },
    { kind: "agg", column: "Year", agg: "distinct count" },
  ],
  filters: [
    { column: "Steps", op: ">", value: 2 },
    { column: "Is First Visit", op: "is not null" },
    { column: "Clinics", op: "in", value: [1, 2, 3] },
  ],
  sort: [{ column: "Clinics", dir: "desc" }],
  track: "explorer",
  plugin: "Datagrid",
};

describe("spec -> config -> spec identity (supported subset)", () => {
  for (const [name, spec] of [
    ["E1 (rates)", E1],
    ["E2 (counts)", E2],
    ["agg + filters + sort", AGG_SPEC],
  ] as const) {
    it(name, () => {
      const config = specToViewerConfig(spec);
      const back = viewerConfigToSpec(config, { dataset: spec.dataset });
      expect(back).toEqual(spec);
    });
  }

  it("column names with spaces, colons, unicode survive", () => {
    const spec: PivotSpec = {
      ...E1,
      groupBy: ["émü→", "Screening: High Blood Pressure"],
      measures: [{ kind: "rate", column: "Treatment: Worms" }],
    };
    const back = viewerConfigToSpec(specToViewerConfig(spec), {
      dataset: spec.dataset,
    });
    expect(back).toEqual(spec);
  });
});

describe("config -> spec -> config (opaque extras)", () => {
  it("round-trips an in-subset viewer config", () => {
    const config: ViewerConfig = {
      plugin: "Datagrid",
      group_by: ["Clinics"],
      split_by: ["Steps"],
      columns: ["Count"],
      aggregates: { Count: "count" },
      expressions: { Count: "1" },
      filter: [["Is First Visit", "==", "Yes"]],
      sort: [],
    };
    const spec = viewerConfigToSpec(config, { dataset: "anc" });
    expect(spec.measures).toEqual([{ kind: "count" }]);
    const forward = specToViewerConfig(spec);
    expect(forward).toEqual({
      ...config,
      title: specTitle(spec),
      plugin_config: LOCKED,
    });
  });

  it("preserves free-typed expressions, settings, plugin_config opaquely", () => {
    const config: ViewerConfig = {
      plugin: "X Bar",
      group_by: ["Clinics"],
      split_by: [],
      columns: ["my expr", "Steps"],
      aggregates: { "my expr": "sum", Steps: "avg" },
      expressions: { "my expr": '"Steps" * 2 + 1' },
      filter: [],
      sort: [],
      settings: true,
      theme: "Pro Dark",
      plugin_config: { edit_mode: "EDIT" },
      title: "my view",
    };
    const spec = viewerConfigToSpec(config, { dataset: "anc" });
    // the recognized part still maps (Steps avg is in-subset)
    expect(spec.measures).toContainEqual({
      kind: "agg",
      column: "Steps",
      agg: "avg",
    });
    // the opaque state round-trips untouched — except the normative edit
    // lock (edit_mode EDIT is discarded and re-locked, VIEWS 6.2.2); the
    // user title survives verbatim
    const forward = specToViewerConfig(spec);
    expect(forward).toEqual({ ...config, plugin_config: LOCKED });
  });

  it("keeps specs valid when nothing is recognizable", () => {
    const config: ViewerConfig = {
      plugin: "Datagrid",
      group_by: [],
      split_by: [],
      columns: ["freeform"],
      aggregates: {},
      expressions: { freeform: "random()" },
      filter: [],
      sort: [],
    };
    const spec = viewerConfigToSpec(config, { dataset: "d" });
    expect(spec.measures.length).toBeGreaterThan(0); // ≥1 measure invariant
    expect(specToViewerConfig(spec)).toEqual({
      ...config,
      title: specTitle(spec),
      plugin_config: LOCKED,
    });
  });
});
