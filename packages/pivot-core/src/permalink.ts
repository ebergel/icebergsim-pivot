// Permalinks (SPEC 2.9): {spec, datasetHash} as base64url JSON in the URL
// fragment (#s=...). A permalink carries a spec and a dataset HASH, never data.
import { err, ok, type Result } from "./result.js";
import { structuredError, type StructuredError } from "./errors.js";
import { canonicalJson } from "./hash.js";
import type { PivotSpec } from "./types.js";

const B64 =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const B64_INDEX = new Map([...B64].map((c, i) => [c, i]));

function toBase64Url(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] as number;
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    out += B64[a >> 2];
    out += B64[((a & 3) << 4) | ((b ?? 0) >> 4)];
    if (b !== undefined) out += B64[((b & 15) << 2) | ((c ?? 0) >> 6)];
    if (c !== undefined) out += B64[c & 63];
  }
  return out;
}

function fromBase64Url(text: string): Uint8Array | null {
  const clean = text.trim();
  if (!/^[A-Za-z0-9\-_]*$/.test(clean) || clean.length % 4 === 1) return null;
  const bytes: number[] = [];
  for (let i = 0; i < clean.length; i += 4) {
    const chunk = [...clean.slice(i, i + 4)].map((ch) => B64_INDEX.get(ch));
    if (chunk.some((v) => v === undefined)) return null;
    const [a, b, c, d] = chunk as [number, number?, number?, number?];
    if (b === undefined) return null;
    bytes.push((a << 2) | (b >> 4));
    if (c !== undefined) bytes.push(((b & 15) << 4) | (c >> 2));
    if (d !== undefined && c !== undefined) bytes.push(((c & 3) << 6) | d);
  }
  return new Uint8Array(bytes);
}

export interface PermalinkPayload {
  readonly spec: PivotSpec;
  readonly datasetHash: string;
}

export function specToPermalink(payload: PermalinkPayload): string {
  const json = canonicalJson({
    spec: payload.spec,
    datasetHash: payload.datasetHash,
  });
  return `#s=${toBase64Url(new TextEncoder().encode(json))}`;
}

export function permalinkToSpec(
  fragment: string,
): Result<PermalinkPayload, StructuredError> {
  let body = fragment.trim();
  if (body.startsWith("#")) body = body.slice(1);
  if (body.startsWith("s=")) body = body.slice(2);
  const bytes = fromBase64Url(body);
  if (bytes === null) {
    return err(structuredError("E_PARSE", "malformed permalink encoding"));
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return err(structuredError("E_PARSE", "permalink payload is not JSON"));
  }
  const obj = parsed as { spec?: PivotSpec; datasetHash?: string };
  if (
    obj === null ||
    typeof obj !== "object" ||
    obj.spec === undefined ||
    typeof obj.datasetHash !== "string" ||
    obj.spec.schema !== "ism.pivot.spec/1"
  ) {
    return err(structuredError("E_PARSE", "permalink payload shape invalid"));
  }
  return ok({ spec: obj.spec, datasetHash: obj.datasetHash });
}
