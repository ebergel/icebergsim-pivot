// Table renderer (VIEWS 6.3): nested row/col headers from paths, totals
// visually distinct, "—" for nulls, thousands separators, rates to 1 decimal.
// Consumes GridModel only; computes nothing (P-V1).
import type { ReactElement } from "react";
import type {
  Cell,
  GridModel,
  PathComponent,
} from "@icebergsim/pivot-core";
import { formatCell, formatPathComponent } from "../format.js";
import { theme } from "../theme.js";

export interface TableGridProps {
  readonly grid: GridModel;
  readonly options?: Readonly<Record<string, unknown>>;
}

const cellStyle: React.CSSProperties = {
  border: `1px solid ${theme.gridLine}`,
  padding: "4px 8px",
  textAlign: "right",
  fontVariantNumeric: "tabular-nums",
};
const headStyle: React.CSSProperties = {
  ...cellStyle,
  textAlign: "left",
  background: theme.totalBackground,
  fontWeight: 600,
};
const totalStyle: React.CSSProperties = {
  ...cellStyle,
  background: theme.totalBackground,
  fontWeight: 600,
};

function measureCells(
  grid: GridModel,
  cells: ReadonlyArray<Cell | null> | undefined,
  keyPrefix: string,
  style: React.CSSProperties,
  testId: string,
): ReactElement[] {
  return grid.measures.map((m, mi) => (
    <td key={`${keyPrefix}-${m.id}`} style={style} data-testid={testId}>
      {formatCell(cells?.[mi] ?? null, m)}
    </td>
  ));
}

export function TableGrid({ grid }: TableGridProps): ReactElement {
  const hasCols = grid.colPaths.length > 0;
  const hasRows = grid.rowPaths.length > 0;
  const measureCount = grid.measures.length;

  // ---- header rows: one per split level, then a measure row when needed
  const headerLevels = hasCols ? grid.colDims.length : 0;
  const headers: ReactElement[] = [];
  for (let level = 0; level < headerLevels; level++) {
    const cellsOut: ReactElement[] = [];
    let i = 0;
    while (i < grid.colPaths.length) {
      const value = grid.colPaths[i]?.[level] ?? null;
      let span = 1;
      while (
        i + span < grid.colPaths.length &&
        JSON.stringify(grid.colPaths[i + span]?.slice(0, level + 1)) ===
          JSON.stringify(grid.colPaths[i]?.slice(0, level + 1))
      ) {
        span++;
      }
      cellsOut.push(
        <th
          key={`h${level}-${i}`}
          colSpan={span * measureCount}
          style={headStyle}
        >
          {formatPathComponent(value)}
        </th>,
      );
      i += span;
    }
    headers.push(
      <tr key={`hl-${level}`}>
        {level === 0 && (
          <th
            rowSpan={headerLevels + (measureCount > 1 ? 1 : 0)}
            colSpan={Math.max(grid.rowDims.length, 1)}
            style={headStyle}
          >
            {grid.rowDims.join(" / ")}
          </th>
        )}
        {cellsOut}
        {level === 0 && hasRows && (
          <th
            rowSpan={headerLevels + (measureCount > 1 ? 1 : 0)}
            colSpan={measureCount}
            style={headStyle}
          >
            Total
          </th>
        )}
      </tr>,
    );
  }
  if (measureCount > 1 || !hasCols) {
    headers.push(
      <tr key="hl-measures">
        {!hasCols && (
          <th colSpan={Math.max(grid.rowDims.length, 1)} style={headStyle}>
            {grid.rowDims.join(" / ") || ""}
          </th>
        )}
        {(hasCols ? grid.colPaths : [[] as ReadonlyArray<PathComponent>]).flatMap(
          (_cp, ci) =>
            grid.measures.map((m) => (
              <th key={`hm-${ci}-${m.id}`} style={headStyle}>
                {m.label}
              </th>
            )),
        )}
        {hasCols && hasRows && measureCount > 1 && null}
      </tr>,
    );
  }

  // ---- body rows in engine order, with subtotal rows after their group
  const subtotalsByPrefix = new Map(
    grid.subtotals.map((s) => [JSON.stringify(s.path), s]),
  );
  const body: ReactElement[] = [];
  grid.rowPaths.forEach((rp, ri) => {
    body.push(
      <tr key={`r-${ri}`} data-testid="grid-row">
        {rp.map((c, level) => (
          <th key={`rh-${level}`} style={headStyle}>
            {formatPathComponent(c)}
          </th>
        ))}
        {hasCols
          ? grid.colPaths.flatMap((_, ci) =>
              measureCells(
                grid,
                grid.cells[ri]?.[ci],
                `c-${ri}-${ci}`,
                cellStyle,
                "grid-cell",
              ),
            )
          : measureCells(
              grid,
              grid.totals.row[ri],
              `c-${ri}`,
              cellStyle,
              "grid-cell",
            )}
        {hasCols &&
          measureCells(
            grid,
            grid.totals.row[ri],
            `rt-${ri}`,
            totalStyle,
            "grid-row-total",
          )}
      </tr>,
    );
    // subtotal row when this leaf closes its level-(depth-1) prefix
    const prefix = rp.slice(0, -1);
    const next = grid.rowPaths[ri + 1];
    const closesGroup =
      prefix.length > 0 &&
      (next === undefined ||
        JSON.stringify(next.slice(0, prefix.length)) !==
          JSON.stringify(prefix));
    if (closesGroup) {
      const sub = subtotalsByPrefix.get(JSON.stringify(prefix));
      if (sub) {
        body.push(
          <tr key={`s-${ri}`} data-testid="grid-subtotal">
            <th colSpan={grid.rowDims.length} style={totalStyle}>
              {sub.path.map(formatPathComponent).join(" / ")} — total
            </th>
            {hasCols &&
              grid.colPaths.flatMap((_, ci) =>
                measureCells(
                  grid,
                  sub.cells[ci],
                  `sc-${ri}-${ci}`,
                  totalStyle,
                  "grid-subtotal-cell",
                ),
              )}
            {measureCells(
              grid,
              sub.total,
              `st-${ri}`,
              totalStyle,
              "grid-subtotal-total",
            )}
          </tr>,
        );
      }
    }
  });

  // ---- grand/total row
  body.push(
    <tr key="grand" data-testid="grid-grand">
      <th colSpan={Math.max(grid.rowDims.length, 1)} style={totalStyle}>
        Total
      </th>
      {hasCols &&
        grid.colPaths.flatMap((_, ci) =>
          measureCells(
            grid,
            grid.totals.col[ci],
            `ct-${ci}`,
            totalStyle,
            "grid-col-total",
          ),
        )}
      {measureCells(grid, grid.totals.grand, "g", totalStyle, "grid-grand-total")}
    </tr>,
  );

  return (
    <table
      data-testid="table-grid"
      style={{ borderCollapse: "collapse", fontSize: 13, color: theme.text }}
    >
      <thead>{headers}</thead>
      <tbody>{body}</tbody>
    </table>
  );
}
