# ENGINE_NOTES.md — agent scratch, NOT source of truth

Empirical observations about `@finos/perspective@3.8.0`. Verified by running the
engine, recorded so the loop doesn't re-discover them. The spec (`spec/SPEC.md`)
always wins on what the numbers must be.

## M2 (spec v1.1) — datagrid editing & viewer title

- **Editing key**: `plugin_config.edit_mode` on the datagrid plugin, values
  `READ_ONLY | EDIT | SELECT_REGION | SELECT_ROW | SELECT_COLUMN`, default
  `READ_ONLY` (`edit_mode || "READ_ONLY"` in perspective-viewer-datagrid
  3.8.0). There is NO `editable` key. In `EDIT` mode cells become
  `contenteditable` and commits write back through
  `table.update([...], { port_id: edit_port })` — real writes to the shared
  Table (the VIEWS 6.2.2 integrity hole).
- **Edit is only reachable on flat views**: the plugin's internal gate
  requires `group_by.length === 0 && split_by.length === 0` (and the viewer
  not `selectable`), so pivoted views (E1/E2) never show the affordance; the
  exposure is the flat default view (e.g. a fresh upload).
- **Affordance text**: the toolbar toggle renders "Read Only" / "Edit" /
  "Row Select" etc. via CSS `content` custom properties
  (`--edit-mode--*--content`); with the lock in place the literal string
  "Edit" never appears (verified by L5's deep-DOM sweep).
- **DOM layout**: `perspective-viewer-datagrid` sits in the viewer's LIGHT
  DOM and hosts `regular-table` inside its own shadow root — deep-DOM probes
  must walk element subtrees piercing every open shadow root, not just
  `viewer.shadowRoot`.
- **Title display**: `config.title` renders as a visible `<input>` in the
  viewer's status bar (shadow DOM); its value is not part of `textContent`.
  Restoring `title` + locked `plugin_config` on non-datagrid plugins
  (Heatmap) is tolerated — unknown plugin_config keys are ignored.

## Phase 0 — WASM under Vite (the spike)

- Perspective 3.8 under a bundler needs **explicit WASM init** — the default
  browser entry does not self-locate its binaries. Three binaries, three init
  calls (all in `apps/explorer/src/main.ts`):
  - `perspective.init_server(fetch(perspective-server.wasm?url))` — the engine.
  - `perspective.init_client(fetch(perspective-js.wasm?url))` — JS client bindings
    (the "Missing perspective-client.wasm" error means this one is absent).
  - `perspective_viewer.init_client(fetch(perspective-viewer.wasm?url))` — viewer UI.
  Vite `?url` imports emit them as assets in `vite build`; same code path works in dev.
- `optimizeDeps.exclude` all four `@finos/perspective*` packages, BUT their CJS
  deps then bypass esbuild interop. Fix: `optimizeDeps.include` with nested
  notation (`"@finos/perspective-viewer-datagrid > chroma-js"`, same for d3fc's
  `chroma-js`, `d3-svg-legend`, `gradient-parser`). Symptom of a missing one:
  `SyntaxError: ... does not provide an export named 'default'` in dev only.
- Build emits `perspective-server.wasm` ~2.3 MB, `perspective-viewer.wasm` ~0.9 MB,
  `perspective-js.wasm` ~0.2 MB. A build output WITHOUT these assets is broken even
  if it compiles.
- Headless Chromium logs `Unknown browser detected. Some features may not work` —
  benign in the smoke test.

## Phase 3 — verified aggregation/expression behavior (@finos/perspective@3.8.0, Node)

- **count** counts ALL rows including nulls (matches S-1 natively; count of any
  column = row count of the cell).
- **sum/avg** skip nulls; all-null cell → engine `null` (matches S-2).
- **median (corrected model, two probe rounds).** Engine median =
  *interpolated* median over values sorted with nulls LAST and COUNTED in
  position, with the result **cast to the column dtype** — integer columns
  round the interpolated value ([1,2,3,4] → round(2.5) = 3), which initially
  masked the interpolation. Two adapter compensations make it exactly match
  pandas `.median()` (S-2): (1) each median measure gets its OWN view with an
  `is not null` filter conjunct on the measured column (removes the
  null-position quirk; groups that vanish from that view are all-null → null);
  (2) the measured column is aliased through `float("col")` so integer medians
  keep the interpolated fraction. Verified against goldens b1_m04 and b2_11.
  (An earlier note here claimed no engine mechanism existed — wrong, based on
  integer-column probes only.)
- **__ROW_PATH__** (multi-level group_by): depth-first — `[]` grand total,
  then each level-1 prefix followed by its children: `[[], [N], [N,A], [N,C],
  [S], ...]`. Leaves = paths of length group_by.length; subtotals = shorter.
  Null group key appears as JSON `null`, sorted last. Integer keys are JSON
  numbers; DATE keys are epoch millis (don't group dates without labeling).
- **split_by** columns named `path.join("|") + "|" + column` (null split value
  → literal string "null" in the name; our null-token normalization removes
  ambiguity). `[]` row of a split view = per-column (col-total) aggregates.
  Values containing "|" would ambiguate name parsing — out of v0 scope.
- **Empty row×col combos**: engine emits `null` for every aggregate incl.
  count (never 0). Adapter uses an always-included row-count column to
  distinguish "empty combo" (cell → null) from "all-null values" (cell with
  v null / n=N=0).
- **split_by WITHOUT group_by is unaggregated** (raw rows split into columns).
  For grand-only / groupBy-less aggregation, group by a constant expression
  (`__ism_all__: 1`) and read the `[]` row.
- **No across-columns row totals in a split view** — totals.row/subtotal
  totals/grand come from a SECOND view with the same group_by/filter and no
  split_by.
- **Expressions**: `null` literal only type-checks when other branches are
  float (use `100.0`, `0.0`); `float('nan')` reliably yields null. `trim()`
  does NOT exist; `lower()` and `match(col, 'regex')` do (Rust regex, `(?i)`
  works; write `\s` as `\\s` inside the ExprTK single-quoted literal).
  `match(null, ...)` → null, and a null condition in `if()` takes the TRUE
  branch — ALWAYS guard with `is_null()` first. Multiple aggregates of one
  column = alias expression columns (`__ism_mK__: "col"`).
- **Filters**: `!=` and `not in` INCLUDE null rows (SPEC 2.10 says exclude) —
  adapter appends an `is not null` conjunct to every comparison op. Numeric
  `> < >= <=` exclude nulls natively. `in` with number lists works.
- **No `table.num_views()`** in the Node runtime; `perspective.system_info()`
  exists (heap numbers). B5 counts view create/dispose through a test proxy.

## Phase 0 — Node runtime

- `import perspective from "@finos/perspective/node"` works in plain Node with no
  init calls; `perspective.table(rows)` directly (no `worker()`).
- First `__ROW_PATH__` observation (group_by ["b"], aggregate sum):
  `{"__ROW_PATH__":[[],["No"],["Yes"]], "a":[6,2,4]}` — index 0 is the **grand
  total** (empty path), leaves follow in engine order. Multi-level behavior to be
  verified in Phase 3.
