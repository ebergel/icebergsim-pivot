// Export surface (VIEWS P-V4): grid CSV, grid JSON (GridModel + manifest),
// permalinks, chart PNG/SVG (ECharts native). Pure typesetting of engine
// numbers — no arithmetic (P-V1).
import {
  buildManifest,
  specToPermalink,
  type Cell,
  type Dataset,
  type GridModel,
  type Manifest,
  type PivotSpec,
} from "@icebergsim/pivot";

function csvEscape(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

function pathText(path: ReadonlyArray<string | null>): string {
  return path.map((c) => c ?? "(null)").join(" / ");
}

function raw(x: number | null | undefined): string {
  return x === null || x === undefined ? "" : String(x);
}

/**
 * GridModel -> CSV. n_of_N measures emit three raw columns (n, N, p).
 * When a manifest is given it is appended as a trailing comment line
 * (SPEC 2.9: every export embeds the reproducibility record).
 */
export function gridToCsv(grid: GridModel, manifest?: Manifest): string {
  // one picker per exported column, reading a cell list indexed by measure
  const headers: string[] = [];
  const pickers: ((cells: ReadonlyArray<Cell | null>) => string)[] = [];
  grid.measures.forEach((m, mi) => {
    if (m.kind === "n_of_N") {
      headers.push(`${m.id} n`, `${m.id} N`, `${m.id} p`);
      pickers.push(
        (cells) => raw(cells[mi]?.n),
        (cells) => raw(cells[mi]?.N),
        (cells) => raw(cells[mi]?.v),
      );
    } else {
      headers.push(m.id);
      pickers.push((cells) => raw(cells[mi]?.v));
    }
  });

  const labelWidth = Math.max(grid.rowDims.length, 1);
  const headerRow: string[] = [...grid.rowDims];
  while (headerRow.length < labelWidth) headerRow.push("");
  if (grid.colPaths.length) {
    for (const cp of grid.colPaths) {
      for (const h of headers) headerRow.push(`${pathText(cp)} | ${h}`);
    }
    for (const h of headers) headerRow.push(`Total | ${h}`);
  } else {
    headerRow.push(...headers);
  }

  const lines = [headerRow.map(csvEscape).join(",")];
  const emit = (
    labels: ReadonlyArray<string>,
    perCol: ReadonlyArray<ReadonlyArray<Cell | null>>,
    total: ReadonlyArray<Cell | null>,
  ): void => {
    const out = [...labels];
    while (out.length < labelWidth) out.push("");
    if (grid.colPaths.length) {
      for (const cells of perCol) {
        for (const pick of pickers) out.push(pick(cells));
      }
    }
    for (const pick of pickers) out.push(pick(total));
    lines.push(out.map(csvEscape).join(","));
  };

  grid.rowPaths.forEach((rp, ri) => {
    emit(
      rp.map((c) => c ?? "(null)"),
      grid.cells[ri] ?? [],
      grid.totals.row[ri] ?? [],
    );
  });
  for (const sub of grid.subtotals) {
    emit(
      sub.path.map((c) => `${c ?? "(null)"} (total)`),
      sub.cells,
      sub.total,
    );
  }
  emit(
    ["Total"],
    grid.colPaths.map((_, ci) => grid.totals.col[ci] ?? []),
    grid.totals.grand,
  );

  if (manifest) {
    lines.push(`# ism.pivot.manifest/1 ${JSON.stringify(manifest)}`);
  }
  return lines.join("\n") + "\n";
}

/**
 * Native SVG export (P-V4; the ECharts renderer is SVG). The manifest is
 * embedded as an SVG <metadata> element so the image itself carries the
 * reproducibility record.
 */
export function chartToSvg(
  chart: { getDataURL(opts?: object): string },
  manifest: Manifest,
): string {
  const dataUrl = chart.getDataURL({ type: "svg" });
  const svg = decodeURIComponent(dataUrl.replace(/^data:image\/svg\+xml;?[^,]*,/, ""));
  const metadata = `<metadata id="ism-pivot-manifest">${JSON.stringify(
    manifest,
  )
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")}</metadata>`;
  return svg.replace(/(<svg[^>]*>)/, `$1${metadata}`);
}

export interface GridExport {
  readonly schema: "ism.pivot.export/1";
  readonly manifest: Manifest;
  readonly grid: GridModel;
}

export function gridJson(
  grid: GridModel,
  dataset: Dataset,
  spec: PivotSpec,
  appVersion: string,
): string {
  const manifest = buildManifest({
    dataset,
    spec,
    appVersion,
    createdAt: new Date().toISOString(),
  });
  const payload: GridExport = { schema: "ism.pivot.export/1", manifest, grid };
  return JSON.stringify(payload, null, 1);
}

export function permalinkFor(spec: PivotSpec, datasetHash: string): string {
  const fragment = specToPermalink({ spec, datasetHash });
  const base = `${location.origin}${location.pathname}`;
  return `${base}${fragment}`;
}

export function downloadText(
  filename: string,
  text: string,
  mime: string,
): void {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
