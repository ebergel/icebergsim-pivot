// Tier L (spec v1.1): L2 SpecLegend rendering, L3 title mapping, L4 edit
// lock — materialized from spec/cases.yaml (L2 strings) and the VIEWS 6.2.1/
// 6.2.2/6.6 contracts. jsdom; the real viewer is exercised by L5 (e2e).
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { createElement } from "react";
import {
  SpecLegend,
  specToViewerConfig,
  viewerConfigToSpec,
  type ViewerConfig,
} from "@icebergsim/pivot";
import { specTitle, type PivotSpec } from "@icebergsim/pivot-core";
import { loadCases, toPivotSpec } from "../setup/cases.js";

const doc = loadCases();
const l2 = doc.cases.find((c) => c.id === "L2_spec_legend");
if (!l2) throw new Error("L2_spec_legend missing from cases.yaml");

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

function withExtra(spec: PivotSpec, extra: Record<string, unknown>): PivotSpec {
  return { ...spec, rendererOptions: { viewerExtra: extra } };
}

// the pinned engine's editing key is plugin_config.edit_mode (ENGINE_NOTES.md)
function editModeOf(config: ViewerConfig): unknown {
  return (config["plugin_config"] as Record<string, unknown> | undefined)?.[
    "edit_mode"
  ];
}

describe("L2_spec_legend [L]", () => {
  for (const entry of l2.legends ?? []) {
    it(`${entry.name}: renders the canonical line`, () => {
      const { container } = render(
        createElement(SpecLegend, { spec: toPivotSpec(entry.spec, "d") }),
      );
      const el = container.querySelector("[data-testid='spec-legend']");
      expect(el, "SpecLegend must render a [data-testid=spec-legend] element")
        .not.toBeNull();
      expect(el?.textContent).toBe(entry.expect);
      // full untruncated line lives in the title attribute (hover tooltip)
      expect(el?.getAttribute("title")).toBe(entry.expect_title ?? entry.expect);
    });
  }

  it("datasetName is accepted but never rendered into the line", () => {
    const spec = toPivotSpec((l2.legends ?? [])[0]!.spec, "d");
    const { container } = render(
      createElement(SpecLegend, { spec, datasetName: "SECRET-NAME" }),
    );
    expect(container.textContent).not.toContain("SECRET-NAME");
  });
});

describe("L3_title_mapping [L]", () => {
  it("restoring E1 yields viewer title specTitle(E1)", () => {
    expect(specToViewerConfig(E1)["title"]).toBe(specTitle(E1));
  });

  it("a saved user title is preserved and never regenerated", () => {
    const spec = withExtra(E1, { title: "My view" });
    expect(specToViewerConfig(spec)["title"]).toBe("My view");

    // save -> spec: the user title round-trips into viewerExtra.title
    const saved = { ...specToViewerConfig(E1), title: "My view" };
    const back = viewerConfigToSpec(saved, { dataset: "anc" });
    const extra = back.rendererOptions?.["viewerExtra"] as
      | Record<string, unknown>
      | undefined;
    expect(extra?.["title"]).toBe("My view");
    expect(specToViewerConfig(back)["title"]).toBe("My view");
  });

  it("an auto-generated title does not round-trip as user intent", () => {
    const saved = specToViewerConfig(E1); // title === specTitle(E1)
    const back = viewerConfigToSpec(saved, { dataset: "anc" });
    const extra = back.rendererOptions?.["viewerExtra"] as
      | Record<string, unknown>
      | undefined;
    expect(extra?.["title"]).toBeUndefined();
  });

  it("clearing the title re-enables auto-titling", () => {
    const saved = { ...specToViewerConfig(E1), title: "" };
    const back = viewerConfigToSpec(saved, { dataset: "anc" });
    const extra = back.rendererOptions?.["viewerExtra"] as
      | Record<string, unknown>
      | undefined;
    expect(extra?.["title"]).toBeUndefined();
    expect(specToViewerConfig(back)["title"]).toBe(specTitle(back));
  });
});

describe("L4_edit_lock [L]", () => {
  it("editing is disabled for plain specs (datagrid and heatmap)", () => {
    expect(editModeOf(specToViewerConfig(E2))).toBe("READ_ONLY");
    expect(editModeOf(specToViewerConfig(E1))).toBe("READ_ONLY");
  });

  it("a viewerExtra attempting to re-enable editing is ignored", () => {
    const spec = withExtra(E2, {
      plugin_config: { edit_mode: "EDIT", scroll_lock: true },
    });
    const config = specToViewerConfig(spec);
    expect(editModeOf(config)).toBe("READ_ONLY");
    // other plugin_config passthrough keys survive the lock
    expect(
      (config["plugin_config"] as Record<string, unknown>)["scroll_lock"],
    ).toBe(true);
  });

  it("a save-restore round-trip cannot resurrect editing", () => {
    const tampered = {
      ...specToViewerConfig(E2),
      plugin_config: { edit_mode: "EDIT" },
    };
    const back = viewerConfigToSpec(tampered, { dataset: "anc" });
    const extra = back.rendererOptions?.["viewerExtra"] as
      | Record<string, unknown>
      | undefined;
    expect(extra?.["plugin_config"]).toBeUndefined(); // lock artifact stripped
    expect(editModeOf(specToViewerConfig(back))).toBe("READ_ONLY");
  });
});
