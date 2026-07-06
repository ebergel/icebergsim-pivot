// Reproducibility record (SPEC 2.9). createdAt is excluded from any hash.
import { datasetHash, specHash } from "./hash.js";
import { ENGINE_VERSION, type Dataset, type Manifest, type PivotSpec } from "./types.js";

export function buildManifest(input: {
  readonly dataset: Dataset;
  readonly spec: PivotSpec;
  readonly appVersion: string;
  readonly createdAt: string;
}): Manifest {
  return {
    schema: "ism.pivot.manifest/1",
    datasetHash: datasetHash(input.dataset),
    datasetName: input.dataset.name,
    rows: input.dataset.rows,
    cols: input.dataset.columns.length,
    specHash: specHash(input.spec),
    spec: input.spec,
    engine: ENGINE_VERSION,
    appVersion: input.appVersion,
    createdAt: input.createdAt,
  };
}
