// <PivotExplorer> (VIEWS 6.2, Track 1): the official @finos/perspective-react
// wrapper bound to the shared Table; restores the mapped config on mount and
// spec/preset change; maps viewer config updates back to PivotSpec and emits
// onSpecChange. The viewer's internal chrome is never reached into — theming
// goes through Perspective's own theme attribute and CSS custom properties.
import { useMemo, useRef, useState, type ReactElement } from "react";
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
  /** open the viewer's drag-and-drop config panel (default true) */
  readonly settings?: boolean;
}

export function PivotExplorer({
  table,
  spec,
  presets,
  onSpecChange,
  theme: themeName,
  settings,
}: PivotExplorerProps): ReactElement {
  const [selected, setSelected] = useState<PivotSpec | undefined>(
    spec ?? presets?.[0]?.spec,
  );
  const hostRef = useRef<HTMLDivElement | null>(null);
  const current = selected;
  const currentKey = current ? specHash(current) : "none";

  const config = useMemo<ViewerConfig>(() => {
    // no spec (e.g. a freshly uploaded dataset): a plain datagrid, ready to
    // pivot — editing locked like every other restore (VIEWS 6.2.2)
    const base: ViewerConfig = current
      ? specToViewerConfig(current)
      : { plugin: "Datagrid", plugin_config: { edit_mode: "READ_ONLY" } };
    return {
      ...base,
      ...(themeName ? { theme: themeName } : {}),
      // free exploration is the point of Track 1 — the drag-and-drop config
      // panel opens unless the spec's saved viewer state says otherwise
      settings: base.settings ?? settings ?? true,
    };
    // currentKey is the canonical identity of `current`
  }, [currentKey, themeName, settings]);

  return (
    <div
      ref={hostRef}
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
            const update = cfg as ViewerConfig;
            // VIEWS 6.2.2: editing is forced off on every config change, not
            // just restores — the toolbar toggle can never stick on EDIT
            const pluginConfig = update["plugin_config"] as
              | Record<string, unknown>
              | undefined;
            const editMode = pluginConfig?.["edit_mode"];
            if (editMode !== undefined && editMode !== "READ_ONLY") {
              const el = hostRef.current?.querySelector(
                "perspective-viewer",
              ) as
                | (HTMLElement & { restore(c: object): Promise<void> })
                | null;
              void el?.restore({ plugin_config: { edit_mode: "READ_ONLY" } });
            }
            if (!onSpecChange) return;
            onSpecChange(
              viewerConfigToSpec(update, {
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
