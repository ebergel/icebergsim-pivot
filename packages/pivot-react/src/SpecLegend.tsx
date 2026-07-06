// <SpecLegend> (VIEWS 6.6, spec v1.1): one plain-text line describing the
// spec — formatting only, never computation (S2 audit applies).
// M1 stub — case L2 must fail on assertions, not imports; real
// implementation lands in M2.
import type { ReactElement } from "react";
import type { PivotSpec } from "@icebergsim/pivot-core";

export interface SpecLegendProps {
  readonly spec: PivotSpec;
  readonly datasetName?: string;
}

export function SpecLegend(_props: SpecLegendProps): ReactElement | null {
  return null;
}
