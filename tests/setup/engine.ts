// Real-engine helpers for Vitest (Node runtime — no mocks, BUILD_PLAN 1.4).
import perspective from "@finos/perspective/node";
import type { Dataset } from "@icebergsim/pivot-core";
import { toEngineColumns } from "@icebergsim/pivot-core";

export interface NodeView {
  to_columns(): Promise<Record<string, unknown[]>>;
  delete(): Promise<void>;
}

export interface NodeTable {
  size(): Promise<number>;
  schema(): Promise<Record<string, string>>;
  view(config?: object): Promise<NodeView>;
  delete(options?: { lazy?: boolean }): Promise<void>;
}

/**
 * One Table per dataset (SPEC 2.8), fed as typed columnar JSON with an
 * explicit schema — the engine's own inference is never used (SPEC 2.1).
 */
export async function tableFromDataset(dataset: Dataset): Promise<NodeTable> {
  const { schema, columns } = toEngineColumns(dataset);
  const table = await (
    perspective as unknown as {
      table(schema: object, options?: object): Promise<NodeTable>;
    }
  ).table(schema);
  await (table as unknown as { update(data: object): Promise<void> }).update(
    columns as object,
  );
  return table;
}
