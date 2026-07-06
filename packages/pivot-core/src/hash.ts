// Canonical serialization + hashing (SPEC 2.2, Appendix A #12): sorted keys,
// so specHash is key-order independent; datasetHash is over the normalized
// data (columns sorted by name), stable across load mechanism.
import { sha256Hex } from "./sha256.js";
import type { Dataset, PivotSpec } from "./types.js";

/** JSON with recursively sorted object keys (arrays keep order). */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => canonicalJson(v ?? null)).join(",")}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries
    .map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`)
    .join(",")}}`;
}

export function canonicalSpecJson(spec: PivotSpec): string {
  return canonicalJson(spec);
}

export function specHash(spec: PivotSpec): string {
  return sha256Hex(canonicalSpecJson(spec));
}

export function datasetHash(dataset: Dataset): string {
  const columns = [...dataset.columns]
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .map((c) => ({ name: c.name, type: c.type, values: c.values }));
  return sha256Hex(canonicalJson({ rows: dataset.rows, columns }));
}
