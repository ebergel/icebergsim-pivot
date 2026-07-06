// The ingestion pipeline entry point (SPEC 2.1):
// parseCsv | parseJson → inferTypes → normalize → Dataset.
import { err, type Result } from "../result.js";
import { structuredError, type StructuredError } from "../errors.js";
import { UPLOAD_MAX_BYTES, type Dataset } from "../types.js";
import { parseCsv } from "./csv.js";
import { parseJson } from "./json.js";
import { normalize } from "./normalize.js";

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
  source: IngestSource,
  opts?: IngestOptions,
): Result<Dataset, StructuredError> {
  const kind: string = source.kind;
  if (kind !== "csv" && kind !== "json") {
    return err(
      structuredError(
        "E_UNSUPPORTED_FORMAT",
        `unsupported source format "${kind}" (v0 accepts csv, json)`,
      ),
    );
  }

  const maxBytes = opts?.maxBytes ?? UPLOAD_MAX_BYTES;
  // UTF-8 length without allocating an encoded copy for the common case
  const byteLength =
    source.text.length > maxBytes
      ? source.text.length
      : new TextEncoder().encode(source.text).length;
  if (byteLength > maxBytes) {
    return err(
      structuredError(
        "E_TOO_LARGE",
        `source is ${byteLength} bytes (max ${maxBytes})`,
      ),
    );
  }

  if (kind === "csv") {
    const parsed = parseCsv(source.text);
    if (!parsed.ok) return parsed;
    return normalize({
      name: source.name,
      header: parsed.value.header,
      rows: parsed.value.rows,
      ...(opts?.rowsMax !== undefined ? { rowsMax: opts.rowsMax } : {}),
    });
  }

  const parsed = parseJson(source.text);
  if (!parsed.ok) return parsed;
  return normalize({
    name: source.name,
    header: parsed.value.header,
    rows: parsed.value.rows,
    ...(opts?.rowsMax !== undefined ? { rowsMax: opts.rowsMax } : {}),
  });
}
