// Explore page (VIEWS 6.4): dataset in <PivotExplorer> with presets E1/E2,
// save-current-as-preset (localStorage), permalink button.
import { useMemo, useState, type ReactElement } from "react";
import {
  PivotExplorer,
  SpecLegend,
  theme,
  type PivotPreset,
  type PivotSpec,
} from "@icebergsim/pivot";
import type { LoadedDataset } from "../datasets.js";
import { ancPresets } from "../presets.js";
import { permalinkFor } from "../exports.js";

export interface ExploreProps {
  readonly data: LoadedDataset;
  readonly initialSpec?: PivotSpec | undefined;
}

const PRESETS_KEY = "ism-pivot-presets";

function savedPresets(datasetHash: string): PivotPreset[] {
  try {
    const all = JSON.parse(localStorage.getItem(PRESETS_KEY) ?? "[]") as {
      hash: string;
      preset: PivotPreset;
    }[];
    return all.filter((e) => e.hash === datasetHash).map((e) => e.preset);
  } catch {
    return [];
  }
}

export function Explore({ data, initialSpec }: ExploreProps): ReactElement {
  const [saved, setSaved] = useState<PivotPreset[]>(() =>
    savedPresets(data.hash),
  );
  const [current, setCurrent] = useState<PivotSpec | null>(initialSpec ?? null);
  const [permalink, setPermalink] = useState<string | null>(null);

  const presets = useMemo<PivotPreset[]>(() => {
    const builtIn =
      data.dataset.name === "ANC Mozambique" ? ancPresets(data.hash) : [];
    return [...builtIn, ...saved];
  }, [data.hash, data.dataset.name, saved]);

  const active = current ?? initialSpec ?? presets[0]?.spec ?? null;

  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column" }}>
      <div
        style={{
          display: "flex",
          gap: 8,
          padding: "4px 8px",
          alignItems: "center",
        }}
      >
        <button
          type="button"
          data-testid="save-preset"
          disabled={!active}
          onClick={() => {
            if (!active) return;
            const name = window.prompt("Preset name?");
            if (!name) return;
            const entry = { hash: data.hash, preset: { name, spec: active } };
            const all = JSON.parse(
              localStorage.getItem(PRESETS_KEY) ?? "[]",
            ) as unknown[];
            localStorage.setItem(PRESETS_KEY, JSON.stringify([...all, entry]));
            setSaved(savedPresets(data.hash));
          }}
          style={{ fontSize: 12 }}
        >
          Save preset
        </button>
        <button
          type="button"
          data-testid="explore-permalink"
          disabled={!active}
          {...(permalink ? { "data-permalink": permalink } : {})}
          onClick={() => {
            if (!active) return;
            const url = permalinkFor(active, data.hash);
            setPermalink(url);
            void navigator.clipboard?.writeText(url).catch(() => undefined);
          }}
          style={{ fontSize: 12 }}
        >
          Permalink
        </button>
        {permalink && (
          <span style={{ fontSize: 11, color: theme.muted }}>copied ✓</span>
        )}
      </div>
      {/* VIEWS 6.6: self-describing chrome, bound to the LIVE spec — it
          tracks user drags via onSpecChange, not just presets */}
      {active && <SpecLegend spec={active} datasetName={data.dataset.name} />}
      <div style={{ flex: 1, minHeight: 0 }}>
        <PivotExplorer
          table={data.table}
          {...(initialSpec ? { spec: initialSpec } : {})}
          presets={presets}
          onSpecChange={setCurrent}
        />
      </div>
    </div>
  );
}
