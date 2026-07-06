// @icebergsim/pivot-core — public surface.
// Phase 1: contracts are real; behavior is stubbed with NOT_IMPLEMENTED so
// the acceptance suite is red for the right reason (BUILD_PLAN Part 5).

import type { StructuredError } from "./errors.js";
import type { Result } from "./result.js";
import type {
  Dataset,
  GridModel,
  Manifest,
  PivotSpec,
} from "./types.js";

export * from "./errors.js";
export * from "./result.js";
export * from "./types.js";

function notImplemented(name: string): Error {
  return new Error(`NOT_IMPLEMENTED: ${name}`);
}

// ---------------------------------------------------------------- ingestion

export interface IngestSource {
  readonly kind: "csv" | "json";
  readonly name: string;
  readonly text: string;
}

export interface IngestOptions {
  readonly rowsMax?: number;
  readonly maxBytes?: number;
}

export function ingest(
  _source: IngestSource,
  _opts?: IngestOptions,
): Result<Dataset, StructuredError> {
  throw notImplemented("ingest");
}

// ---------------------------------------------------------------- hashing

export function datasetHash(_dataset: Dataset): string {
  throw notImplemented("datasetHash");
}

export function specHash(_spec: PivotSpec): string {
  throw notImplemented("specHash");
}

export function canonicalSpecJson(_spec: PivotSpec): string {
  throw notImplemented("canonicalSpecJson");
}

// ---------------------------------------------------------------- spec

export function validateSpec(
  _spec: PivotSpec,
  _dataset: Dataset,
): Result<PivotSpec, StructuredError> {
  throw notImplemented("validateSpec");
}

// ---------------------------------------------------------------- permalink

export interface PermalinkPayload {
  readonly spec: PivotSpec;
  readonly datasetHash: string;
}

export function specToPermalink(_payload: PermalinkPayload): string {
  throw notImplemented("specToPermalink");
}

export function permalinkToSpec(
  _fragment: string,
): Result<PermalinkPayload, StructuredError> {
  throw notImplemented("permalinkToSpec");
}

// ---------------------------------------------------------------- manifest

export function buildManifest(_input: {
  readonly dataset: Dataset;
  readonly spec: PivotSpec;
  readonly appVersion: string;
  readonly createdAt: string;
}): Manifest {
  throw notImplemented("buildManifest");
}

// ---------------------------------------------------------------- engine

/** Perspective Table handle (structurally typed in Phase 3). */
export type EngineTable = object;

export function rate100Expression(_column: string): string {
  throw notImplemented("rate100Expression");
}

export function yes01Expression(_column: string): string {
  throw notImplemented("yes01Expression");
}

/**
 * Dataset -> engine-ready columnar payload + schema (SPEC 2.1: the engine's
 * own inference is never used).
 */
export function toEngineColumns(_dataset: Dataset): {
  readonly schema: Readonly<Record<string, string>>;
  readonly columns: Readonly<Record<string, ReadonlyArray<unknown>>>;
} {
  throw notImplemented("toEngineColumns");
}

/** PivotSpec -> engine views -> GridModel (adapter + shapeGrid composed). */
export function runSpec(
  _table: EngineTable,
  _spec: PivotSpec,
  _meta: { readonly datasetHash: string; readonly rows: number },
): Promise<Result<GridModel, StructuredError>> {
  throw notImplemented("runSpec");
}

export const PIVOT_CORE_VERSION = "0.0.0";
