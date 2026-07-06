// Explore page (VIEWS 6.4): dataset in <PivotExplorer> with presets E1/E2.
// Phase 6 adds the dataset selector, save-as-preset, and permalinks.
import { useEffect, useState, type ReactElement } from "react";
import { PivotExplorer, type PivotSpec } from "@icebergsim/pivot";
import type { LoadedDataset } from "../datasets.js";
import { ancPresets } from "../presets.js";

export interface ExploreProps {
  readonly data: LoadedDataset;
  readonly onSpecChange?: (spec: PivotSpec) => void;
}

export function Explore({ data, onSpecChange }: ExploreProps): ReactElement {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!ready) {
      setReady(true);
      document.body.dataset["appReady"] = "true";
    }
  }, [ready]);

  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column" }}>
      <PivotExplorer
        table={data.table}
        presets={ancPresets(data.hash)}
        {...(onSpecChange ? { onSpecChange } : {})}
      />
    </div>
  );
}
