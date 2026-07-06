// @icebergsim/pivot-core — public surface.
// Phase 2: ingestion, hashing, validation, permalinks, manifests are real.
// Phase 3 (pending): expressions and the runSpec pivot path.

export * from "./errors.js";
export * from "./result.js";
export * from "./types.js";

export { ingest, type IngestOptions, type IngestSource } from "./ingest/ingest.js";
export { parseCsv, type RawTable } from "./ingest/csv.js";
export { parseJson, type RawJsonTable } from "./ingest/json.js";
export type { RawValue } from "./ingest/infer.js";
export {
  canonicalJson,
  canonicalSpecJson,
  datasetHash,
  specHash,
} from "./hash.js";
export { sha256Hex } from "./sha256.js";
export { validateSpec } from "./spec.js";
export {
  permalinkToSpec,
  specToPermalink,
  type PermalinkPayload,
} from "./permalink.js";
export { buildManifest } from "./manifest.js";
export {
  runSpec,
  toEngineColumns,
  toEngineView,
  type EngineTable,
  type EngineView,
  type EngineViewConfigs,
  type MedianViewConfigs,
} from "./adapter.js";
export { rate100Value, yes01Value } from "./rate.js";
export {
  notNull01Expression,
  ONE_EXPRESSION,
  quoteColumn,
  rate100Expression,
  yes01Expression,
} from "./expressions.js";
export { measureLabel, specTitle } from "./title.js";
export {
  pathLabel,
  shapeGrid,
  type EngineColumns,
  type MeasurePlan,
  type ShapeInput,
} from "./shape.js";

export const PIVOT_CORE_VERSION = "0.0.0";
