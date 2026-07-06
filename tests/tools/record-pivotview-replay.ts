// Records real-engine view outputs for the jsdom PivotView tests (the Node
// engine cannot boot under jsdom — emscripten's environment sniffing sees
// `window`; ENGINE_NOTES.md). Regenerate after adapter changes:
//   npx vite-node tests/tools/record-pivotview-replay.ts
// The replay is honest: byte-for-byte outputs of the pinned engine.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  ingest,
  toEngineView,
  unwrap,
  type PivotSpec,
} from "@icebergsim/pivot-core";
import { fixtureText, loadCases, toPivotSpec } from "../setup/cases.js";
import { tableFromDataset } from "../setup/engine.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, "../components/fixtures/worked8-replay.json");

const doc = loadCases();
const a1 = doc.cases.find((x) => x.id === "A1_worked8_report");
if (!a1?.spec) throw new Error("A1 case missing");

const reportSpec = toPivotSpec(a1.spec, "worked8");
const emptySpec: PivotSpec = {
  ...reportSpec,
  filters: [{ column: "clinic", op: "==", value: "ZZZ" }],
};

const ds = unwrap(
  ingest({ kind: "csv", name: "worked8.csv", text: fixtureText("worked8.csv") }),
);
const table = await tableFromDataset(ds);

const replay: Record<string, unknown> = {};
const record = async (spec: PivotSpec): Promise<void> => {
  const configs = toEngineView(spec);
  const all: object[] = [
    configs.rows,
    ...(configs.split ? [configs.split] : []),
    ...(configs.cols ? [configs.cols] : []),
    ...configs.medians.flatMap((m) => [m.rows, ...(m.split ? [m.split] : [])]),
  ];
  for (const config of all) {
    const view = await table.view(config);
    replay[JSON.stringify(config)] = await view.to_columns();
    await view.delete();
  }
};

await record(reportSpec);
await record(emptySpec);
replay["__schema__"] = await table.schema();
replay["__meta__"] = { specs: ["worked8_report", "worked8_empty"], rows: ds.rows };

mkdirSync(path.dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(replay, null, 1) + "\n");
console.log(`recorded ${Object.keys(replay).length - 2} view outputs -> ${OUT}`);
