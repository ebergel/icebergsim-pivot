// CSV parsing via papaparse (FP-5: parsing only; no typing here).
import Papa from "papaparse";
import { err, ok, type Result } from "../result.js";
import { structuredError, type StructuredError } from "../errors.js";

export interface RawTable {
  /** trimmed header names, source order */
  readonly header: ReadonlyArray<string>;
  /** raw string cells, [row][col]; short rows padded with "" */
  readonly rows: ReadonlyArray<ReadonlyArray<string>>;
}

export function parseCsv(text: string): Result<RawTable, StructuredError> {
  if (text.trim() === "") {
    return err(structuredError("E_NO_COLUMNS", "CSV source is empty"));
  }
  const parsed = Papa.parse<string[]>(text, {
    header: false,
    skipEmptyLines: true,
    dynamicTyping: false,
  });

  const fatal = parsed.errors.find(
    (e) => e.type === "Quotes" || e.type === "Delimiter",
  );
  if (fatal) {
    return err(
      structuredError("E_PARSE", `CSV parse error: ${fatal.message}`, {
        ...(fatal.row !== undefined ? { row: fatal.row } : {}),
      }),
    );
  }

  const data = parsed.data;
  const headerRow = data[0];
  if (!headerRow || headerRow.length === 0 || headerRow.every((h) => h === "")) {
    return err(structuredError("E_NO_COLUMNS", "CSV has no header columns"));
  }
  const header = headerRow.map((h) => h.trim());

  const width = header.length;
  const rows = data.slice(1).map((r) => {
    if (r.length === width) return r;
    const padded = r.slice(0, width);
    while (padded.length < width) padded.push("");
    return padded;
  });

  return ok({ header, rows });
}
