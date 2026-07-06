# VIEWS.md — components, views, and the app

**SOURCE OF TRUTH.** Transcribed from BUILD_PLAN.md Part 6.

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
