# Change Spec — Explorer Labeling & Edit Lock (icebergsim-pivot)

**A small, human-approved maintenance change: make the Explore tab self-describing (axis legend + auto-title) and remove the in-grid editing affordance. No engine change, no semantics change, no golden regeneration.**

Applies to: `icebergsim-pivot` (the Perspective workhorse). Scope guard: `spec/goldens/**`, `oracle/`, S-rules S-1..S-7, `GridModel`, and all Track-2 report machinery are untouched — `oracle --check` must stay green from start to finish. This document *is* the human approval required for a spec change: amend `spec/VIEWS.md` (and the one SPEC.md paragraph noted below), bump the spec minor version, add a changelog entry, and add cases L1–L5 to `spec/cases.yaml`. Once written, the new cases fall under the inviolable rule like any other.

Porting note: `icebergsim-pivot-classic` does **not** receive this change automatically. Per `PROVENANCE.md`, porting to the sibling is a separate, human-decided act (and largely unnecessary there — PivotTable.js prints axis names natively).

---

## Change 1 — `SpecLegend` (self-describing chrome)

**Problem.** The Perspective datagrid encodes dimensions positionally: group-by and split-by *values* appear on the grid, but the dimension *names* (e.g., Clinics, Month) exist only in the config panel. With the panel collapsed, the table is unlabeled.

**Contract.** New component `packages/pivot-react/src/SpecLegend.tsx`:

```ts
type SpecLegendProps = { spec: PivotSpec; datasetName?: string };
```

Renders a single line of plain text (wrapping allowed), built **only** from spec fields — formatting, never computation (the S2 stats-leak audit applies):

```
Rows: Is First Visit › Clinics · Columns: Steps · Measure: Rate of Screening: Proteinuria · Filter: Is First Visit = Yes
```

**Formatting rules (normative):**
- `Rows:` = `groupBy` joined with `›` (nesting order). Omit the segment entirely when `groupBy` is empty; same for `Columns:`/`splitBy`.
- `Measure:` always present. Labels by kind: `count` → `Count`; `agg` → `<Agg> of <column>` with Agg capitalized (`Sum`, `Avg`, `Min`, `Max`, `Median`, `Distinct count`); `rate` → `Rate of <column>`; `n_of_N` → `n/N of <column>`. Multiple measures joined with `, `.
- `Filter:` = each filter as `<column> <op> <value>` (`in`/`not in` render the value list, up to 3 values then `… (+k)`). At most 3 filters shown, then `+k more`; the full text goes in the element's `title` attribute (hover tooltip).
- Deterministic output: same spec ⇒ same string (it will be pinned by exact cases).

**Placement.** `apps/explorer` Explore page renders `<SpecLegend>` directly above the viewer, bound to the live spec (it updates on `onSpecChange`, so it tracks user drags, not just presets). Reuse on the Reports page header is optional and not a gate.

## Change 2 — Auto-title from the spec

**Contract.** New pure function in pivot-core (`packages/pivot-core/src/title.ts`):

```ts
specTitle(spec: PivotSpec): string
// "<Measure labels> — <groupBy names joined ›> × <splitBy names joined ›>"
```

Rules: measure labels as in Change 1; if `splitBy` is empty, drop `× …`; if `groupBy` is also empty, emit `<Measures> — overall`. Examples that become canonical expected values (L1): preset **E1** → `Rate of Screening: Proteinuria — Is First Visit › Clinics × Steps`; preset **E2** → `Count — Is First Visit › Clinics › Screening: Proteinuria × Steps`.

**Mapping rule (`<PivotExplorer>` spec ↔ viewer config).** On restore, the viewer's title is set to `rendererOptions.viewerExtra.title` if the user has saved a custom one, else `specTitle(spec)`. A user-typed title entered in the viewer round-trips into `viewerExtra.title` on save and is never overwritten by the generator; clearing it re-enables auto-titling. Result: every preset and permalink arrives self-captioned in the status bar, and user intent wins.

## Change 3 — In-grid editing hard-disabled

**Problem and rationale.** The "Edit" affordance under each datagrid column header enables cell editing, and datagrid edits write back to the underlying Perspective `Table` — which is the *shared* table behind every view of the loaded dataset. An edit in Explore would silently diverge Reports, exports, and the dataset-hash/manifest guarantees. This is a data-integrity hole, not a styling preference.

**Rule (normative).** The explorer's config mapping **always** forces the datagrid plugin's editing off on every restore and config change; a `viewerExtra` passthrough attempting to re-enable it is ignored. Dataset modification is out of scope for this app — the supported path is uploading a corrected file. (The exact plugin-config key is implementation, verified against the pinned engine version and recorded in `ENGINE_NOTES.md`; the requirement — no editing affordance, no writes reaching the `Table` — is the spec.) Add one sentence to `spec/SPEC.md` §datasets: *loaded datasets are immutable for the lifetime of the session.*

---

## New cases (add to `spec/cases.yaml`; expected strings above are canonical on commit)

- **L1 — `specTitle` exact fixtures.** The E1/E2 strings above verbatim; plus: no `splitBy` (`Count — Clinics`), no dims (`Count — overall`), multi-measure (`Count, Rate of out — clinic × step` on the `worked8` spec family), `agg` capitalization (`Median of visits — district › clinic × step`).
- **L2 — `SpecLegend` rendering (jsdom/RTL).** Given a spec with 2 groupBy, 1 splitBy, `rate` measure, and 1 filter: the rendered text contains each segment exactly per the Change-1 rules. Given 5 filters: shows 3 + `+2 more`, full text present in `title` attr. Given empty `groupBy`: no `Rows:` segment. The component contains no arithmetic on data (S2 audit sweep includes it).
- **L3 — title mapping behavior.** Restoring preset E1 yields viewer title `specTitle(E1)`. A round-trip with `viewerExtra.title = "My view"` preserves `My view` and does not regenerate; clearing it restores auto-titling. (Unit level against the mapping functions; no real viewer needed.)
- **L4 — edit lock.** The spec→viewer-config mapping output has editing disabled for every input, including a `viewerExtra` that tries to set it on; a save→restore round-trip cannot resurrect it. (Unit level.)
- **L5 — e2e (one Playwright spec, appended to the existing suite).** On the Explore page with preset E2 active: the legend line matches the L1/L2 rules for E2; the status bar shows the E2 auto-title; no `Edit` text is present in the grid header region; switching to E1 updates legend and title. 

No golden files are added or modified. Coverage gates unchanged.

## Phases and gates (a two-gate maintenance run)

| Phase | Does | Gate |
|---|---|---|
| M1 — Spec & target | Amend `spec/VIEWS.md` (Changes 1–3 contracts) + the SPEC.md immutability sentence; bump spec minor version + changelog; add L1–L5 to `cases.yaml` | Full inherited suite green; `oracle --check` green; L1–L5 present and **failing for the right reason** |
| M2 — Implement | `title.ts`, `SpecLegend.tsx`, mapping changes (title + edit lock), Explore-page wiring | Everything green including L5 e2e and coverage; S2 audit run over the new components reports clean; one commit per gate |

**Definition of done:** L1–L5 green; whole pre-existing suite green with goldens byte-identical; the Explore tab, with the config panel collapsed, fully answers "what am I looking at" from the legend + title alone; no editing affordance anywhere in the grid.

## Kickoff prompt (paste into Claude Code in `icebergsim-pivot`)

> A small human-approved maintenance change, specified in `CHANGE_SPEC_icebergsim-pivot_explorer-labeling.md` — read it fully, then read the relevant sections of `spec/VIEWS.md` and `CLAUDE.md`. Scope guard: S-rules, oracle, and goldens are untouched; `oracle --check` and the full inherited suite must stay green throughout. Work the two phases in order: M1 amends the spec files, bumps the version, writes the changelog entry, and adds cases L1–L5 (red for the right reason); M2 implements `specTitle`, `SpecLegend`, the title mapping rule, and the edit hard-lock, ending with everything green including the new e2e case and a clean S2 audit of the new components. The canonical L1 strings are in the change spec — implement to them; never adjust them. Commit once per green gate. This should be a short run; stop and ask only if a rule in the change spec conflicts with observed engine behavior.
