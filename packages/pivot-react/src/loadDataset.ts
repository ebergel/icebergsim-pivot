// loadDataset (VIEWS 6.5): ingestion -> Perspective Table, the one-call path
// for hosts (icebergsim-grt: simulated matrices -> array-of-objects ->
// loadDataset -> both components). The HOST must initialize the engine WASM
// first (see the embed guide); the engine import is dynamic so Node-side
// consumers and tests don't pull the browser runtime.
import {
  datasetHash,
  ingest,
  toEngineColumns,
  err,
  ok,
  structuredError,
  type Dataset,
  type EngineTable,
  type IngestOptions,
  type IngestSource,
  type Result,
  type StructuredError,
} from "@icebergsim/pivot-core";

export interface LoadedDataset {
  readonly dataset: Dataset;
  readonly hash: string;
  readonly table: EngineTable;
}

export async function loadDataset(
  source: IngestSource,
  opts?: IngestOptions,
): Promise<Result<LoadedDataset, StructuredError>> {
  const parsed = ingest(source, opts);
  if (!parsed.ok) return parsed;
  const dataset = parsed.value;
  try {
    const perspective = (await import("@finos/perspective")).default;
    const worker = await (
      perspective as unknown as {
        worker(): Promise<{
          table(schema: object): Promise<
            EngineTable & { update(data: object): Promise<void> }
          >;
        }>;
      }
    ).worker();
    const { schema, columns } = toEngineColumns(dataset);
    const table = await worker.table(schema);
    await table.update(columns as object);
    return ok({ dataset, hash: datasetHash(dataset), table });
  } catch (cause) {
    return err(
      structuredError("E_ENGINE", `engine table creation failed: ${String(cause)}`, {
        detail: { dataset: dataset.name },
      }),
    );
  }
}
