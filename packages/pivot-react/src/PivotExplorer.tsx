// <PivotExplorer> (VIEWS 6.2, Track 1): the official @finos/perspective-react
// wrapper bound to the shared Table; restores the mapped config on mount and
// spec/preset change; maps viewer config updates back to PivotSpec and emits
// onSpecChange. The viewer's internal chrome is never reached into — theming
// goes through Perspective's own theme attribute and CSS custom properties.
import { useMemo, useState, type ReactElement } from "react";
import { PerspectiveViewer } from "@finos/perspective-react";
import { specHash, type PivotSpec } from "@icebergsim/pivot-core";
import { specToViewerConfig, viewerConfigToSpec, type ViewerConfig } from "./viewerConfig.js";
import { theme as tokens } from "./theme.js";

export interface PivotPreset {
  readonly name: string;
  readonly spec: PivotSpec;
}

export interface PivotExplorerProps {
  readonly table: object | Promise<object>;
  readonly spec?: PivotSpec;
  readonly presets?: ReadonlyArray<PivotPreset>;
  readonly onSpecChange?: (spec: PivotSpec) => void;
  readonly theme?: string;
}

export function PivotExplorer({
  table,
  spec,
  presets,
  onSpecChange,
  theme: themeName,
}: PivotExplorerProps): ReactElement {
  const [selected, setSelected] = useState<PivotSpec | undefined>(
    spec ?? presets?.[0]?.spec,
  );
  const current = selected;
  const currentKey = current ? specHash(current) : "none";

  const config = useMemo<ViewerConfig | undefined>(() => {
    if (!current) return undefined;
    return {
      ...specToViewerConfig(current),
      ...(themeName ? { theme: themeName } : {}),
    };
    // currentKey is the canonical identity of `current`
  }, [currentKey, themeName]);

  return (
    <div
      data-testid="pivot-explorer"
      style={{ display: "flex", flexDirection: "column", height: "100%" }}
    >
      {presets && presets.length > 0 && (
        <div
          role="toolbar"
          aria-label="Presets"
          style={{ display: "flex", gap: 8, padding: 8 }}
        >
          {presets.map((p) => (
            <button
              key={p.name}
              type="button"
              data-preset={p.name}
              onClick={() => {
                setSelected(p.spec);
                onSpecChange?.(p.spec);
              }}
              style={{
                padding: "4px 12px",
                border: `1px solid ${tokens.gridLine}`,
                borderRadius: 4,
                background:
                  current === p.spec ? tokens.control : tokens.background,
                color: current === p.spec ? "#fff" : tokens.text,
                cursor: "pointer",
              }}
            >
              {p.name}
            </button>
          ))}
        </div>
      )}
      <div style={{ flex: 1, minHeight: 0 }}>
        {/* keyed by spec identity: each instance performs exactly one
            load+restore — concurrent restores on one element race and can
            merge states (observed with rapid preset switches) */}
        <PerspectiveViewer
          key={currentKey}
          table={table as never}
          config={config as never}
          onConfigUpdate={(cfg: unknown) => {
            if (!onSpecChange) return;
            onSpecChange(
              viewerConfigToSpec(cfg as ViewerConfig, {
                dataset: current?.dataset ?? "",
              }),
            );
          }}
          style={{ height: "100%", width: "100%" }}
        />
      </div>
    </div>
  );
}
