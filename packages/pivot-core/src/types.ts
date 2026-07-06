// The contracts transcribed from spec/SPEC.md (2.1, 2.2, 2.6, 2.9, 2.10).
// Types are immutable records (FP-1).

// ---------------------------------------------------------------- datasets

export type ColumnType =
  | "integer"
  | "float"
  | "date"
  | "datetime"
  | "boolean"
  | "string";

export type CellValue = string | number | boolean | null;

export interface DataColumn {
  readonly name: string;
  readonly type: ColumnType;
  /** SPEC 2.1: distinct non-null values, lowercased+trimmed, ⊆ {yes,no} */
  readonly yesno: boolean;
  readonly nulls: number;
  readonly values: ReadonlyArray<CellValue>;
}

export type WarningCode = "W_MIXED_TYPES";

export interface IngestWarning {
  readonly column: string;
  readonly code: WarningCode;
  readonly message: string;
}

export interface Dataset {
  readonly name: string;
  readonly rows: number;
  readonly columns: ReadonlyArray<DataColumn>;
  readonly warnings: ReadonlyArray<IngestWarning>;
}

// ---------------------------------------------------------------- PivotSpec

export type FilterOp =
  | "=="
  | "!="
  | "in"
  | "not in"
  | ">"
  | "<"
  | ">="
  | "<="
  | "is null"
  | "is not null";

export type FilterScalar = string | number | boolean;

export interface Filter {
  readonly column: string;
  readonly op: FilterOp;
  readonly value?: FilterScalar | ReadonlyArray<FilterScalar>;
}

export interface Sort {
  readonly column: string;
  readonly dir: "asc" | "desc";
}

export type Aggregator =
  | "sum"
  | "avg"
  | "min"
  | "max"
  | "median"
  | "distinct count";

export type Measure =
  | { readonly kind: "count" }
  | { readonly kind: "agg"; readonly column: string; readonly agg: Aggregator }
  | { readonly kind: "rate"; readonly column: string }
  | { readonly kind: "n_of_N"; readonly column: string };

export interface PivotSpec {
  readonly schema: "ism.pivot.spec/1";
  readonly dataset: string;
  readonly groupBy: ReadonlyArray<string>;
  readonly splitBy: ReadonlyArray<string>;
  readonly measures: ReadonlyArray<Measure>;
  readonly filters: ReadonlyArray<Filter>;
  readonly sort?: ReadonlyArray<Sort>;
  readonly track: "explorer" | "report";
  readonly plugin?: string;
  readonly renderer?: "heatmap" | "table" | "bar";
  readonly rendererOptions?: Readonly<Record<string, unknown>>;
}

// ---------------------------------------------------------------- GridModel

export type PathComponent = string | null;

export interface Cell {
  readonly v: number | null;
  readonly n?: number;
  readonly N?: number;
}

export interface GridMeasure {
  readonly id: string;
  readonly kind: Measure["kind"];
  readonly label: string;
}

/** SPEC 2.10: intermediate row totals for multi-level groupBy. */
export interface GridSubtotal {
  readonly path: ReadonlyArray<PathComponent>;
  readonly cells: ReadonlyArray<ReadonlyArray<Cell | null>>;
  readonly total: ReadonlyArray<Cell>;
}

export interface GridMeta {
  readonly datasetHash: string;
  readonly specHash: string;
  readonly engine: string;
  readonly rows: number;
}

export interface GridModel {
  readonly schema: "ism.pivot.grid/1";
  readonly rowDims: ReadonlyArray<string>;
  readonly colDims: ReadonlyArray<string>;
  readonly rowPaths: ReadonlyArray<ReadonlyArray<PathComponent>>;
  readonly colPaths: ReadonlyArray<ReadonlyArray<PathComponent>>;
  readonly measures: ReadonlyArray<GridMeasure>;
  /** [row][col][measure] */
  readonly cells: ReadonlyArray<ReadonlyArray<ReadonlyArray<Cell | null>>>;
  readonly totals: {
    readonly row: ReadonlyArray<ReadonlyArray<Cell>>;
    readonly col: ReadonlyArray<ReadonlyArray<Cell>>;
    readonly grand: ReadonlyArray<Cell>;
  };
  readonly subtotals: ReadonlyArray<GridSubtotal>;
  readonly meta: GridMeta;
}

// ---------------------------------------------------------------- manifest

export interface Manifest {
  readonly schema: "ism.pivot.manifest/1";
  readonly datasetHash: string;
  readonly datasetName: string;
  readonly rows: number;
  readonly cols: number;
  readonly specHash: string;
  readonly spec: PivotSpec;
  readonly engine: string;
  readonly appVersion: string;
  /** excluded from any hash */
  readonly createdAt: string;
}

// ---------------------------------------------------------------- constants

export const ENGINE_VERSION = "@finos/perspective@3.8.0";
export const ROWS_MAX = 1_000_000;
export const UPLOAD_MAX_BYTES = 100 * 1024 * 1024;
