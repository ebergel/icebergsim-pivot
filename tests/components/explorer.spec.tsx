// <PivotExplorer> unit tests with a STUBBED <perspective-viewer> element
// (BUILD_PLAN 1.4/Appendix A #6 — the real viewer runs only in Playwright).
import { beforeAll, describe, expect, it, vi } from "vitest";
import { render, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { PivotExplorer, type ViewerConfig } from "@icebergsim/pivot";
import type { PivotSpec } from "@icebergsim/pivot-core";

const restoreCalls: ViewerConfig[] = [];

beforeAll(() => {
  class FakeViewer extends HTMLElement {
    load = vi.fn(() => Promise.resolve());
    eject = vi.fn();
    delete = vi.fn(() => Promise.resolve());
    restore = vi.fn((config: ViewerConfig) => {
      restoreCalls.push(config);
      this.dispatchEvent(
        new CustomEvent("perspective-config-update", { detail: config }),
      );
      return Promise.resolve();
    });
  }
  customElements.define("perspective-viewer", FakeViewer);
});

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

describe("PivotExplorer (stubbed viewer element)", () => {
  it("restores the first preset's mapped config on mount", async () => {
    restoreCalls.length = 0;
    const table = {};
    render(
      createElement(PivotExplorer, {
        table,
        presets: [
          { name: "E1", spec: E1 },
          { name: "E2", spec: E2 },
        ],
      }),
    );
    await waitFor(() => expect(restoreCalls.length).toBeGreaterThan(0));
    const config = restoreCalls[restoreCalls.length - 1] as ViewerConfig;
    expect(config.plugin).toBe("Heatmap");
    expect(config.group_by).toEqual(["Is First Visit", "Clinics"]);
    expect(config.filter).toEqual([["Is First Visit", "==", "Yes"]]);
  });

  it("switching preset restores its config and emits the mapped spec", async () => {
    restoreCalls.length = 0;
    const seen: PivotSpec[] = [];
    const { getByText } = render(
      createElement(PivotExplorer, {
        table: {},
        presets: [
          { name: "E1", spec: E1 },
          { name: "E2", spec: E2 },
        ],
        onSpecChange: (s: PivotSpec) => seen.push(s),
      }),
    );
    await waitFor(() => expect(restoreCalls.length).toBeGreaterThan(0));
    getByText("E2").click();
    await waitFor(() => {
      const last = restoreCalls[restoreCalls.length - 1] as ViewerConfig;
      expect(last.plugin).toBe("Datagrid");
      expect(last.group_by).toEqual([
        "Is First Visit",
        "Clinics",
        "Screening: Proteinuria",
      ]);
    });
    // the viewer's config-update event mapped back to a spec
    await waitFor(() => {
      const last = seen[seen.length - 1];
      expect(last?.groupBy).toEqual([
        "Is First Visit",
        "Clinics",
        "Screening: Proteinuria",
      ]);
      expect(last?.measures).toEqual([{ kind: "count" }]);
    });
  });
});
