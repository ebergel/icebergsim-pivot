// <SpecLegend> (VIEWS 6.6, spec v1.1): one plain-text line describing the
// spec — Rows / Columns / Measure / Filter segments. Formatting ONLY, built
// from spec fields; no data values are touched (P-V1, S2 audit applies).
// Canonical strings are pinned by case L2.
import type { ReactElement } from "react";
import {
  measureLabel,
  type Filter,
  type PivotSpec,
} from "@icebergsim/pivot-core";
import { theme as tokens } from "./theme.js";

export interface SpecLegendProps {
  readonly spec: PivotSpec;
  readonly datasetName?: string;
}

const SHOWN_FILTERS = 3;
const SHOWN_LIST_VALUES = 3;

function filterText(f: Filter): string {
  if (f.op === "is null" || f.op === "is not null") {
    return `${f.column} ${f.op}`;
  }
  if (f.op === "in" || f.op === "not in") {
    const values = Array.isArray(f.value) ? f.value : [f.value];
    const shown = values.slice(0, SHOWN_LIST_VALUES).map(String).join(", ");
    const hidden = values.length - SHOWN_LIST_VALUES;
    return `${f.column} ${f.op} ${shown}${hidden > 0 ? ` … (+${hidden})` : ""}`;
  }
  const op = f.op === "==" ? "=" : f.op; // canonical line renders == as =
  return `${f.column} ${op} ${String(f.value)}`;
}

function legendLine(spec: PivotSpec, maxFilters: number | null): string {
  const segments: string[] = [];
  if (spec.groupBy.length > 0) {
    segments.push(`Rows: ${spec.groupBy.join(" › ")}`);
  }
  if (spec.splitBy.length > 0) {
    segments.push(`Columns: ${spec.splitBy.join(" › ")}`);
  }
  segments.push(`Measure: ${spec.measures.map(measureLabel).join(", ")}`);
  if (spec.filters.length > 0) {
    const texts = spec.filters.map(filterText);
    const capped = maxFilters !== null && texts.length > maxFilters;
    const shown = capped
      ? `${texts.slice(0, maxFilters).join(", ")} +${texts.length - (maxFilters as number)} more`
      : texts.join(", ");
    segments.push(`Filter: ${shown}`);
  }
  return segments.join(" · ");
}

export function SpecLegend({
  spec,
  datasetName,
}: SpecLegendProps): ReactElement {
  const full = legendLine(spec, null);
  return (
    <div
      data-testid="spec-legend"
      title={full}
      aria-label={
        datasetName === undefined
          ? "View definition"
          : `View definition — ${datasetName}`
      }
      style={{
        fontSize: 12,
        color: tokens.muted,
        padding: "2px 8px",
        whiteSpace: "normal",
      }}
    >
      {legendLine(spec, SHOWN_FILTERS)}
    </div>
  );
}
