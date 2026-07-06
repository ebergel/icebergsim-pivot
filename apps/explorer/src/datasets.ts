// Dataset loading at the app edge (FP-5: fetch/File APIs live here, not in
// core). One engine Table per dataset (SPEC 2.8), fed typed columnar JSON
// with an explicit schema — never the engine's own CSV inference.
import {
  datasetHash,
  ingest,
  toEngineColumns,
  unwrap,
  type Dataset,
  type EngineTable,
} from "@icebergsim/pivot";
import { engineReady } from "./boot.js";

export interface LoadedDataset {
  readonly dataset: Dataset;
  readonly hash: string;
  readonly table: EngineTable;
}

async function tableFor(dataset: Dataset): Promise<EngineTable> {
  const perspective = await engineReady;
  const { schema, columns } = toEngineColumns(dataset);
  const worker = await perspective.worker();
  const table = await (
    worker as unknown as {
      table(schema: object): Promise<EngineTable & { update(d: object): Promise<void> }>;
    }
  ).table(schema);
  await (table as { update(d: object): Promise<void> }).update(
    columns as object,
  );
  return table;
}

export async function loadDatasetFromText(
  kind: "csv" | "json",
  name: string,
  text: string,
): Promise<LoadedDataset> {
  return registerDataset(unwrap(ingest({ kind, name, text })));
}

/** Ingested dataset (e.g. from the Upload page) -> engine Table + hash. */
export async function registerDataset(dataset: Dataset): Promise<LoadedDataset> {
  return {
    dataset,
    hash: datasetHash(dataset),
    table: await tableFor(dataset),
  };
}

/** The bundled ANC Mozambique demo (SPEC 2.1). */
export async function loadBundledAnc(): Promise<LoadedDataset> {
  const response = await fetch(`${import.meta.env.BASE_URL}data/anc.csv.gz`);
  if (!response.ok) {
    throw new Error(`failed to fetch ANC data: ${response.status}`);
  }
  // Some static servers transparently decode .gz (Content-Encoding); others
  // hand back raw bytes. The gzip magic decides which case this is.
  const buf = new Uint8Array(await response.arrayBuffer());
  const isGzip = buf[0] === 0x1f && buf[1] === 0x8b;
  const text = isGzip
    ? await new Response(
        new Response(buf).body?.pipeThrough(new DecompressionStream("gzip")),
      ).text()
    : new TextDecoder().decode(buf);
  return loadDatasetFromText("csv", "ANC Mozambique", text);
}
