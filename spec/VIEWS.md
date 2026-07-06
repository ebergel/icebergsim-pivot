# VIEWS.md — components, views, and the app

**SOURCE OF TRUTH.** Transcribed from BUILD_PLAN.md Part 6; v1.1 amendments
from `CHANGE_SPEC_icebergsim-pivot_explorer-labeling.md` (human-approved).

Spec version: **1.1** (see `spec/CHANGELOG.md`).

## 6.1 Principles

- **P-V1 — The engine computes; React renders.** Every number a component
  displays exists in a `GridModel` (or in the viewer's own output). Renderers
  may sort by provided keys, scale axes to provided values, and format; they
  may not aggregate, divide, or derive. `n/N (p %)` is three engine numbers
  typeset together (S-4).
- **P-V2 — Two tracks, one contract.** Track 1 and Track 2 are both driven by
  PivotSpec. Anything Track 1's viewer can save restores through the same spec
  (supported subset + opaque extras, SPEC 2.2); every Track-2 view is a spec
  plus a renderer id.
- **P-V3 — Honest states.** Every panel implements loading / empty / error
  (`StructuredError` surfaced with its code) / null-cell (S-6) states.
- **P-V4 — Reproducibility surfaced.** Each view exposes: download grid CSV,
  download grid JSON (GridModel + manifest), copy permalink, export PNG/SVG
  (ECharts native).

## 6.2 `<PivotExplorer>` (Track 1)

Props: `{ table, spec?, presets?, onSpecChange?, theme? }`. Wraps
`@finos/perspective-react`'s viewer bound to the shared `Table`; `restore()`s
the mapped config on mount/spec change; listens for config updates, maps back
to PivotSpec, emits `onSpecChange`. Preset picker renders above the viewer.
Theming via Perspective's CSS custom properties, aligned to the icebergsim
palette (Okabe–Ito accents; control `#0072B2`, treatment `#E69F00` where arm
semantics exist). The viewer's internal chrome is never reached into.

### 6.2.1 Auto-title from the spec (v1.1)

`specTitle(spec)` — a pure function in pivot-core
(`packages/pivot-core/src/title.ts`) — renders

```
"<Measure labels> — <groupBy names joined ›> × <splitBy names joined ›>"
```

Measure labels as in 6.6. If `splitBy` is empty, the `× …` clause is dropped;
if `groupBy` is also empty, the title is `<Measures> — overall`. Canonical
expected values (pinned by L1): preset **E1** →
`Rate of Screening: Proteinuria — Is First Visit › Clinics × Steps`;
preset **E2** →
`Count — Is First Visit › Clinics › Screening: Proteinuria × Steps`.

**Mapping rule.** On restore, the viewer's title is set to
`rendererOptions.viewerExtra.title` if the user has saved a custom one, else
`specTitle(spec)`. A user-typed title entered in the viewer round-trips into
`viewerExtra.title` on save and is never overwritten by the generator;
clearing it re-enables auto-titling. Result: every preset and permalink
arrives self-captioned in the status bar, and user intent wins.

### 6.2.2 In-grid editing hard-disabled (v1.1)

Datagrid edits write back to the underlying Perspective `Table` — the *shared*
table behind every view of the loaded dataset. An edit in Explore would
silently diverge Reports, exports, and the dataset-hash/manifest guarantees:
a data-integrity hole, not a styling preference. **Rule (normative):** the
explorer's config mapping **always** forces the datagrid plugin's editing off
on every restore and config change; a `viewerExtra` passthrough attempting to
re-enable it is ignored. Dataset modification is out of scope for this app —
the supported path is uploading a corrected file. The exact plugin-config key
is implementation, verified against the pinned engine version and recorded in
`ENGINE_NOTES.md`; the requirement — no editing affordance, no writes reaching
the `Table` — is the spec. See also SPEC 2.1: loaded datasets are immutable
for the lifetime of the session.

## 6.3 `<PivotView>` (Track 2)

Props: `{ table, spec, renderer, rendererOptions?, onGrid? }`. Owns the `View`
lifecycle (create on spec change, dispose on cleanup — B5 guards leaks), calls
adapter + shapeGrid, passes the `GridModel` to the renderer. Renderers (all
consume GridModel only):

- **`heatmap`** (ECharts, SVG): rows = rowPaths, cols = colPaths, color = first
  `rate`/`agg` measure; null ⇒ background/white cell; hover tooltip shows all
  measures (`n/N (p %)` when present); color scale fixed [0, 100] for rates,
  data-driven otherwise (min/max of provided values — allowed).
- **`table`**: nested row/col headers from paths, total rows/cols visually
  distinct, `—` for nulls, thousands separators, rates to 1 decimal.
- **`bar`** (ECharts): one series per colPath, x = rowPaths; suitable for
  single-measure comparisons.

## 6.4 The app (`apps/explorer`)

- **Explore page.** Dataset selector (bundled ANC + uploaded),
  `<PivotExplorer>` with presets E1/E2, save-current-as-preset (localStorage),
  permalink button.
- **Reports page.** The ANC report generalized to *any* loaded dataset: pick a
  `yesno` column (outcome), optional row/col dimensions (defaults transcribed
  from the original: rows Clinics, cols Is Intervention Step + Steps when
  present), optional filter dropdowns bound to low-cardinality columns (the
  original's visit selector generalized). Renders D2/D3-style `<PivotView>`s.
- **Upload page.** Drag-drop CSV/JSON → ingestion report (inferred types,
  `yesno` flags, null counts, warnings, errors with codes) → confirm → dataset
  becomes selectable everywhere. Client-side only; nothing leaves the browser.
- **About page.** What the tool is, the ANC trial provenance and citation,
  links, and the reproducibility story.

## 6.5 Package boundary (`@icebergsim/pivot`)

Public API: `PivotExplorer`, `PivotView`, renderers, `loadDataset` (ingestion →
Perspective Table), PivotSpec/GridModel types, `specToPermalink`/
`permalinkToSpec`, theme tokens. `examples/minimal-host` imports **the built
package** and renders both tracks on a 20-row inline dataset — the executable
proof that dropping tabulation into `icebergsim-grt` is an import, not an
integration project. The embed guide (Phase 8) shows the GRT case explicitly:
simulated `Y`/`X` matrices → array-of-objects → `loadDataset` → both
components.

## 6.6 `<SpecLegend>` (v1.1 — self-describing chrome)

**Problem.** The Perspective datagrid encodes dimensions positionally:
group-by and split-by *values* appear on the grid, but the dimension *names*
(e.g., Clinics, Month) exist only in the config panel. With the panel
collapsed, the table is unlabeled.

**Contract.** `packages/pivot-react/src/SpecLegend.tsx`:

```ts
type SpecLegendProps = { spec: PivotSpec; datasetName?: string };
```

Renders a single line of plain text (wrapping allowed), built **only** from
spec fields — formatting, never computation (the S2 stats-leak audit applies):

```
Rows: Is First Visit › Clinics · Columns: Steps · Measure: Rate of Screening: Proteinuria · Filter: Is First Visit = Yes
```

**Formatting rules (normative):**

- `Rows:` = `groupBy` joined with `›` (nesting order). Omit the segment
  entirely when `groupBy` is empty; same for `Columns:`/`splitBy`. Segments
  are joined with ` · `.
- `Measure:` always present. Labels by kind: `count` → `Count`; `agg` →
  `<Agg> of <column>` with Agg capitalized (`Sum`, `Avg`, `Min`, `Max`,
  `Median`, `Distinct count`); `rate` → `Rate of <column>`; `n_of_N` →
  `n/N of <column>`. Multiple measures joined with `, `.
- `Filter:` = each filter as `<column> <op> <value>`, joined with `, `; the
  `==` op displays as `=` (per the canonical line above); `in`/`not in`
  render the value list joined with `, `, up to 3 values then `… (+k)`.
  Value-less ops (`is null`/`is not null`) render as `<column> <op>`. At most
  3 filters shown, then `+k more`; the full untruncated line goes in the
  element's `title` attribute (hover tooltip).
- Deterministic output: same spec ⇒ same string (pinned by exact cases L2).
- `datasetName` is accepted for context but never rendered into the line
  (the text is built only from spec fields).

**Placement.** The Explore page renders `<SpecLegend>` directly above the
viewer, bound to the live spec (it updates on `onSpecChange`, so it tracks
user drags, not just presets). Reuse on the Reports page header is optional
and not a gate.

## Shipped presets (Appendix B of BUILD_PLAN; D-scenario inputs)

- **E1 Explore (rates):** filter `Is First Visit == Yes`; groupBy
  [Is First Visit, Clinics]; splitBy [Steps]; measure
  rate(`Screening: Proteinuria`); Track 1, heatmap plugin.
- **E2 Explore (counts):** groupBy [Is First Visit, Clinics,
  `Screening: Proteinuria`]; splitBy [Steps]; measure count; Track 1, datagrid.
- **R1 Outcomes (%):** params outcome ∈ the 9 yes/no columns, visit ∈ {First,
  Follow-up, All} (filter on Is First Visit); groupBy [Clinics]; splitBy
  [Is Intervention Step, Steps]; measure rate(outcome); Track 2 heatmap; null
  cells white (S-6).
- **R2 Outcomes (n/N):** same parameterization; measure n_of_N(outcome);
  Track 2 table; cells `n/N (p %)`.

## Canonical demo scenarios (Part 5; e2e targets)

- **D1 — Explore.** ANC data in `<PivotExplorer>`, restoring preset E1 and
  toggling to E2.
- **D2 — Outcomes (%).** Track-2 report: clinic × (intervention, step) heatmap
  of any of the 9 outcomes, visit filter, null cells white — the Lancet
  Figure 2, expanded.
- **D3 — Outcomes (n/N).** Same parameterization, table renderer, cells
  `n/N (p %)`.
- **D4 — Bring your own data.** Upload `messy.csv`: inference report shown,
  yes/no columns flagged, a rate view built on an uploaded column, permalink
  round-trip.
