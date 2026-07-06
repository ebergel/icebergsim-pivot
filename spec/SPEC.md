# SPEC.md — icebergsim-pivot specification

**SOURCE OF TRUTH.** Transcribed from BUILD_PLAN.md Part 2. Code adapts to this
document, never the reverse (see CLAUDE.md, "The inviolable rule").

Spec version: **1.1** (see `spec/CHANGELOG.md`).

## 2.1 Datasets and ingestion

A **dataset** is a named rectangular table: columns with unique names, one
inferred type each, rows may contain nulls. Sources in v0: bundled demo files,
CSV upload, JSON upload (array-of-objects or column-oriented). Arrow/Parquet are
out of scope for v0 (`E_UNSUPPORTED_FORMAT`). Loaded datasets are **immutable
for the lifetime of the session** (v1.1): nothing writes back to the engine
`Table`; in-grid editing is hard-disabled (VIEWS 6.2.2), and the supported
correction path is uploading a fixed file.

**Ingestion pipeline (pivot-core, pure):** `parseCsv | parseJson → inferTypes → normalize → Dataset`.

- **Type inference (per column, on non-null values, in order):** integer →
  float → ISO-8601 date/datetime → boolean (`true/false`, case-insensitive) →
  string. Mixed numeric/string ⇒ string, with a per-column `warnings` entry
  (never a silent coercion). Empty string, `NA`, `N/A`, `null` (case-insensitive,
  trimmed) ⇒ null before inference. Numeric literals must be in canonical form
  (optional leading minus, no leading zeros other than `0` itself, no
  thousands separators): values like `03` or `007` remain strings so that
  zero-padded codes survive round-trip unchanged.
- **Yes/no detection:** a string column qualifies as *binary yes/no* iff its
  distinct non-null values, lowercased and trimmed, ⊆ `{yes, no}`. Qualifying
  columns keep their original values AND are flagged `yesno: true`, which makes
  the derived **rate column** available (2.3).
- **Constraints:** unique column names after trimming (`E_DUPLICATE_COLUMNS`);
  ≥ 1 column (`E_NO_COLUMNS`); ≥ 1 row (`E_EMPTY_DATA`); ≤ `ROWS_MAX` rows and
  ≤ `UPLOAD_MAX_BYTES` (`E_TOO_LARGE`); parse failures report row/column context
  (`E_PARSE`).
- The normalized dataset is handed to Perspective as typed columnar JSON with an
  explicit schema — the engine's own CSV inference is **not** used (control and
  testability live in pivot-core).

**The ANC demo dataset.** `oracle/convert_anc.py` converts the original
`appData.rds` (via `pyreadr`) to `apps/explorer/public/data/anc.csv.gz` and
asserts shape **218,277 rows × 16 columns** and the exact column list (7 design
variables: Clinics, Year, Month, Study Month, Is Intervention Step, Steps,
Is First Visit; 9 yes/no outcomes: Screening: High Blood Pressure / Proteinuria
/ Syphilis / HIV / Anemia; Treatment: Syphilis / HIV / Worms / Malaria).

The committed file's sha256 (checked by case A8):

```
7d439fa091db4bc0207a63003ffccd51fd41520dbfbb6b8ae256f9c717f874a7
```

## 2.2 The PivotSpec contract

The serializable source of truth for any view. Superset-wrapper of Perspective's
viewer config, plus this project's semantics (derived columns, NA policy,
measures):

```ts
type PivotSpec = {
  schema: "ism.pivot.spec/1";
  dataset: string;                        // dataset id (hash-addressed at runtime)
  groupBy: string[];                      // row dimensions (order = nesting)
  splitBy: string[];                      // column dimensions
  measures: Measure[];                    // ≥ 1
  filters: Filter[];                      // [{column, op: "=="|"!="|"in"|"not in"|">"|"<"|">="|"<="|"is null"|"is not null", value}]
  sort?: Sort[];
  track: "explorer" | "report";           // Track 1 vs Track 2
  plugin?: string;                        // Track 1: perspective plugin name
  renderer?: "heatmap" | "table" | "bar"; // Track 2: ECharts/table renderer id
  rendererOptions?: Record<string, unknown>;
};

type Measure =
  | { kind: "count" }                                        // number of rows in cell
  | { kind: "agg"; column: string; agg: "sum"|"avg"|"min"|"max"|"median"|"distinct count" }
  | { kind: "rate"; column: string }                         // yes/no column → % Yes among non-missing
  | { kind: "n_of_N"; column: string };                      // yes/no column → {n, N, p}
```

Rules: `groupBy`/`splitBy`/measure columns must exist (`E_BAD_SPEC` with field
context); `rate`/`n_of_N` require `yesno` columns; specs round-trip
`PivotSpec → JSON → PivotSpec` identically (Tier P); a canonical JSON
serialization (sorted keys) defines `specHash`. Track-1 viewer state maps
bidirectionally to PivotSpec **for the supported subset** — viewer features
outside the subset (e.g., free-typed expressions a user adds by hand) are
preserved opaquely in `rendererOptions.viewerExtra` and round-trip untouched.

## 2.3 Required semantics (what the numbers must be)

These definitions are normative. The oracle encodes them; the engine adapter
must realize them by whatever legitimate engine mechanism works (derived
expression columns, filters, aggregate selection). All are defined **per
cell**, where a cell is the subset of rows matching one `groupBy` path × one
`splitBy` path after `filters`.

- **S-1 `count`** = number of rows in the cell (nulls included).
- **S-2 `agg(column, f)`** = `f` over the **non-null** values of `column` in the
  cell; if all values are null, the result is **null** (never 0, never NaN).
- **S-3 rate transform.** For a yes/no column, define the derived numeric column
  `rate100`: `'yes' → 100`, `'no' → 0`, null → null (matching after
  lowercase+trim). Then **`rate` = avg(rate100)** under S-2. Consequences:
  denominator = non-missing count; a cell with no non-missing values has rate
  **null**.
- **S-4 `n_of_N`.** `n` = count of `yes`; `N` = count of non-null values; `p` =
  the engine's `avg(rate100)` for the same cell (i.e., S-3). **`p` is never
  recomputed from `n`/`N` in TS code** — the three numbers are three engine
  aggregates: `n = sum(yes01)` where `yes01` is the 1/0/null indicator,
  `N = count of non-null`, `p = avg(rate100)`. Empty cell: `n = 0, N = 0,
  p = null`.
- **S-5 margins.** Row totals, column totals, and the grand total are the same
  definitions applied to the union cell (a row total aggregates over all
  columns for that row path). Totals of `rate` are pooled means over
  non-missing rows — **not** means of cell rates.
- **S-6 null display rule (report views).** A null measure renders as an
  empty/white cell in heatmaps and `—` in tables (reproducing and generalizing
  the Lancet figure's "denominator 0 ⇒ white cell" footnote).
- **S-7 float discipline.** All aggregation is engine float64; goldens compare
  with relative tolerance `1e-9`; integers (`count`, `n`, `N`) compare exactly.

Engine-behavior gaps are handled in the adapter, never by weakening S-rules.
Two known watch-points to verify empirically in Phase 3 and record in
`ENGINE_NOTES.md` (an agent-maintained scratch doc, explicitly *not* source of
truth): whether Perspective's `count`/`avg` null handling matches S-1/S-2
natively, and how `__ROW_PATH__` encodes multi-level totals (2.6).

## 2.4 Expression builders

`pivot-core/src/expressions.ts` emits Perspective expression strings for
derived columns, e.g. `rate100(col)` and `yes01(col)` via the engine's
conditional syntax (indicatively `if("col" == 'Yes', 100, if("col" == 'No', 0,
null))`, adjusted to the pinned engine's actual syntax and to value
normalization). Exact expression text is **implementation**, verified by
fixtures; the *semantics* (S-3) are the spec. Builders must handle column names
containing spaces, colons, and quotes (the ANC names contain both `:` and
spaces — a canonical hazard).

## 2.5 Canonical worked example (human-verified; the seed of Tier A)

Dataset `worked8` (8 rows):

| # | clinic | step | first_visit | out |
|---|--------|------|-------------|-----|
| 1 | A | 1 | Yes | Yes |
| 2 | A | 1 | Yes | No  |
| 3 | A | 1 | Yes | *null* |
| 4 | A | 2 | Yes | Yes |
| 5 | A | 2 | Yes | Yes |
| 6 | B | 1 | Yes | No  |
| 7 | B | 2 | Yes | *null* |
| 8 | B | 2 | No  | Yes |

Spec `worked8_report`: filter `first_visit == "Yes"` (keeps rows 1–7),
`groupBy = [clinic]`, `splitBy = [step]`, measures `count`, `rate(out)`,
`n_of_N(out)`. Required results (every cell hand-derived; canonical):

| cell | count | n | N | rate / p |
|------|-------|---|---|----------|
| A×1 | 3 | 1 | 2 | 50 |
| A×2 | 2 | 2 | 2 | 100 |
| B×1 | 1 | 0 | 1 | 0 |
| B×2 | 1 | 0 | 0 | **null** |
| row A total | 5 | 3 | 4 | 75 |
| row B total | 2 | 0 | 1 | 0 |
| col 1 total | 4 | 1 | 3 | 100/3 ≈ 33.333333333 |
| col 2 total | 3 | 2 | 2 | 100 |
| grand total | 7 | 3 | 5 | 60 |

This one fixture pins: null-skipping (S-2/S-3), the count-vs-N distinction
(cell A×1: count 3, N 2), the empty-cell rule (B×2), pooled-margin semantics
(col-1 total is 100/3, **not** mean(50, 0) = 25 — S-5), and filtering. It is
encoded in `spec/cases.yaml` as Tier-A cases and *also* run through the oracle
as golden `worked8_report.json` — the hand derivation and pandas must agree
before anything freezes.

## 2.6 Engine adapter and GridModel [the core correctness surface]

`toEngineView(table, spec) → View` translates a PivotSpec into a Perspective
view config (group_by, split_by, columns, aggregates, filter, expressions).
`shapeGrid(viewOutput, spec) → GridModel` reorganizes the engine's columnar
output — including `__ROW_PATH__` rows (grand total, intermediate levels for
multi-level `groupBy`, leaves) — into:

```ts
type GridModel = {
  schema: "ism.pivot.grid/1";
  rowDims: string[]; colDims: string[];
  rowPaths: string[][]; colPaths: string[][];        // leaf paths, engine order
  measures: { id: string; kind: Measure["kind"]; label: string }[];
  cells: (Cell | null)[][][];                        // [row][col][measure]; Cell = {v: number|null, n?: number, N?: number}
  totals: { row: Cell[][]; col: Cell[][]; grand: Cell[] };
  meta: { datasetHash: string; specHash: string; engine: string; rows: number };
};
```

`shapeGrid` performs **no arithmetic** on values — it maps, indexes, and
labels. Distinguishing leaf rows from total rows in `__ROW_PATH__` output, and
aligning split-by column names to `colPaths`, is exactly where pivot adapters
go subtly wrong; the worked example plus a multi-level fixture (A2) pin it.
`GridModel` is the payload every Track-2 renderer consumes and every export
serializes — the analogue of the sibling repos' versioned PlotData.

## 2.7 Validation error codes

| code | condition |
|---|---|
| `E_PARSE` | malformed CSV/JSON (reports row/col) |
| `E_UNSUPPORTED_FORMAT` | not CSV/JSON (v0) |
| `E_EMPTY_DATA` / `E_NO_COLUMNS` | zero rows / zero columns |
| `E_DUPLICATE_COLUMNS` | column names collide after trim |
| `E_TOO_LARGE` | rows > `ROWS_MAX` (1,000,000) or bytes > `UPLOAD_MAX_BYTES` (100 MB) |
| `E_BAD_SPEC` | unknown column, non-yesno column in `rate`/`n_of_N`, bad op/aggregator (field-level context) |
| `E_ENGINE` | engine call failed (wrapped, spec attached for repro) |

## 2.8 Performance guidance and budgets

Perspective is built for this scale; the risks are integration, not throughput.
Normative points: **one `Table` per loaded dataset**, reused across all views
(never re-ingest per view); `View`s are created per spec and **disposed** on
unmount/change (leak test: create/dispose 100 views, live-view count returns to
baseline); ingestion streams the CSV parse (papaparse chunk mode) to avoid
double-buffering 100 MB strings. **Budgets (asserted in `slow` perf tests;
`provisional: true` until measured on CI, then frozen):** ANC dataset (218k
rows) load + first explorer render < 5 s; any ANC report view (Track 2)
< 1.5 s; the `unit` suite < 90 s.

## 2.9 Reproducibility record

Every export (grid CSV/JSON, chart image metadata, permalink) embeds:

```
{ schema: "ism.pivot.manifest/1", datasetHash, datasetName, rows, cols,
  specHash, spec, engine: "@finos/perspective@<pinned>", appVersion,
  createdAt }            // createdAt excluded from any hash
```

Permalinks encode `{spec, datasetHash}` as base64url JSON in the URL fragment
(`#s=...`); the app refuses to silently apply a permalink whose `datasetHash`
doesn't match the loaded dataset (it warns and asks).

## 2.10 Authored clarifications (fixed at Phase 1, before case freeze)

Details the BUILD_PLAN delegates to spec authoring. Frozen with the rest of
this document — the inviolable rule applies.

- **Filter null semantics.** The comparison ops `==`, `!=`, `in`, `not in`,
  `>`, `<`, `>=`, `<=` never match null values (SQL-style): a row with a null
  in the filtered column is excluded by all of them. Nulls are selected only
  via `is null` / excluded only via `is not null`.
- **Intermediate row totals (`subtotals`).** For `groupBy` with ≥ 2 levels,
  `GridModel` carries one entry per non-leaf, non-root path:
  `subtotals: { path: (string|null)[]; cells: (Cell|null)[][]; total: Cell[] }[]`
  where `cells` is `[colPath][measure]` (S-5 applied to the union cell of the
  partial path × that column path) and `total` is the partial path's row total
  across all columns. Empty array when `groupBy.length <= 1`. Column-side
  intermediate totals are NOT part of grid v1.
- **Path representation.** `rowPaths` / `colPaths` components are the group
  labels rendered as canonical strings (integers without decoration: `1`, not
  `1.0`); a null group key is JSON `null`. Element type is `(string|null)[][]`.
  Golden comparison is by **path lookup** (the sets of paths must match
  exactly; per-path cells compare under S-7); engine-native ordering of
  `rowPaths`/`colPaths` is not pinned by goldens.
- **Cell shape.** `count` / `agg` / `rate` measures produce `{v}`; `n_of_N`
  produces `{v: p, n, N}`. A row×col combination with zero matching rows has
  the S-rule values (`count` 0; `agg` null; `rate` null; `n_of_N` n=0, N=0,
  p=null); an engine-absent combination may shape to `null` only where the
  golden also has no rows — goldens always materialize explicit cells.
- **Measure ids.** `count` → `"count"`; `agg` → `"<agg>:<column>"` (e.g.
  `"sum:visits"`); `rate` → `"rate:<column>"`; `n_of_N` → `"n_of_N:<column>"`.
  Golden files assert `id` and `kind`; `label` is presentation and is not
  golden-asserted.
- **All-null columns** infer as type `string` with `nulls` = row count and no
  `yesno` flag.
- **`meta.rows`** is the row count of the ingested dataset (pre-filter).

## Defaults (Appendix B of BUILD_PLAN)

Engine `@finos/perspective` pinned **3.8.0** (upgrade = spec event) ·
`ROWS_MAX = 1,000,000` · `UPLOAD_MAX_BYTES = 100 MB` · yes/no map:
lowercase+trim, `yes→100, no→0`; nulls: `''`, `NA`, `N/A`, `null` · date
parsing: ISO-8601 only · golden tolerance 1e-9 relative (integers exact) ·
fast-check: 25 runs dev / 100 CI, fixed seed · coverage: core ≥ 95 %, react
≥ 85 % · fast suite < 90 s · ECharts SVG renderer · Playwright chromium-only ·
Node ≥ 20 · oracle Python ≥ 3.12 with uv-locked pandas + pyreadr.
