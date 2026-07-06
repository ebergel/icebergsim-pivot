// Shipped ANC presets, transcribed from the original server.R
// (spec/VIEWS.md, Appendix B of BUILD_PLAN).
import type { PivotPreset } from "@icebergsim/pivot";
import type { PivotSpec } from "@icebergsim/pivot";

const base = (dataset: string): Omit<PivotSpec, "groupBy" | "splitBy" | "measures" | "filters"> => ({
  schema: "ism.pivot.spec/1",
  dataset,
  track: "explorer",
});

export function ancPresets(dataset: string): PivotPreset[] {
  return [
    {
      name: "E1 Explore (rates)",
      spec: {
        ...base(dataset),
        groupBy: ["Is First Visit", "Clinics"],
        splitBy: ["Steps"],
        measures: [{ kind: "rate", column: "Screening: Proteinuria" }],
        filters: [{ column: "Is First Visit", op: "==", value: "Yes" }],
        plugin: "Heatmap",
      },
    },
    {
      name: "E2 Explore (counts)",
      spec: {
        ...base(dataset),
        groupBy: ["Is First Visit", "Clinics", "Screening: Proteinuria"],
        splitBy: ["Steps"],
        measures: [{ kind: "count" }],
        filters: [],
        plugin: "Datagrid",
      },
    },
  ];
}
