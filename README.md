# icebergsim-pivot

**A standalone, fully static React data explorer on the FINOS Perspective
WebAssembly engine — packaged for reuse across the icebergsim suite, with a
pandas differential oracle keeping every number honest.**

**Live demo:** <https://ebergel.github.io/icebergsim-pivot/>

Program sibling of `icebergsim-grt` / `icebergsim-rct`. Handle: `ISM_PVT_R`.

## What it does

- **Free exploration (Track 1)** — the full `<perspective-viewer>` with
  drag-and-drop grouping, splitting, filtering and chart plugins, named
  presets, and save/restore of configurations mapped to a serializable
  `PivotSpec`.
- **Locked report views (Track 2)** — parameterized, chrome-free ECharts
  renderers fed by the headless engine: rate heatmaps (`% Yes` among
  non-missing, empty cells white) and `n/N (p %)` tables where the three
  numbers are three engine aggregates typeset together — never recomputed
  in JavaScript.
- **Yes/no columns are first-class** — auto-detected at ingestion
  (case/whitespace-insensitive) and given derived rate columns usable in any
  view.
- **Reproducibility** — every export (grid CSV, grid JSON, chart SVG) embeds
  an `ism.pivot.manifest/1` record (dataset hash, spec hash, engine version);
  permalinks carry `{spec, datasetHash}` and the app refuses to silently
  apply a permalink to the wrong dataset.
- **Bring your own data** — CSV/JSON upload with a full inference report;
  everything runs client-side.

The bundled demo is the **ANC Mozambique** stepped-wedge trial dataset
(218,277 antenatal visits × 16 variables) from
[github.com/ebergel/ANCMozambique](https://github.com/ebergel/ANCMozambique);
the report views reproduce and generalize the trial's clinic × step outcome
figures.

## Why the numbers can be trusted

Correctness is spec-driven (`spec/SPEC.md`, `spec/cases.yaml` are the source
of truth) and pinned by three independent anchors:

1. a hand-verified worked example (every cell, margin, and empty-cell rule
   derived on paper before any code);
2. an **independent pandas oracle** (`oracle/`) that computes the required
   semantics S-1..S-7 through a completely different code path — never
   touching Perspective — and freezes golden fixtures byte-identically
   (CI re-runs it in `--check` mode);
3. property invariants (row-order invariance, concatenation additivity,
   bounds) run against the real engine with fast-check.

The engine is pinned exactly (`@finos/perspective@3.8.0`); verified engine
behaviors and adapter compensations are recorded in `ENGINE_NOTES.md`.

## Repository layout

- `packages/pivot-core` — pure TypeScript: PivotSpec/GridModel contracts,
  ingestion (typing, yes/no detection), expression builders, engine adapter,
  grid shaping, hashing, permalinks. Result-typed errors, no DOM, no classes.
- `packages/pivot-react` — `@icebergsim/pivot`: `<PivotExplorer>` (Track 1),
  `<PivotView>` + ECharts renderers (Track 2), `loadDataset`. See its
  [README](packages/pivot-react/README.md) for the public API and
  [docs/EMBED.md](docs/EMBED.md) for the icebergsim-grt embed guide.
- `apps/explorer` — the app (Explore / Reports / Upload / About).
- `examples/minimal-host` — embeddability proof against the built package.
- `oracle/` — uv-managed pandas fixture generator (never imports perspective).
- `spec/` — SPEC.md, VIEWS.md, cases.yaml, fixtures, frozen goldens.

## Commands

```
npm run dev          # explorer app (vite)
npm run check:fast   # typecheck + unit suite (the edit-loop gate)
npm test             # all vitest projects (unit, unit-dom, slow)
npm run e2e          # Playwright: smoke, D1-D4, minimal-host (dev + build)
npm run build        # library -> app -> minimal-host
cd oracle && uv run gen_fixtures.py --check   # golden byte-identity
```

## Status

All BUILD_PLAN phases 0–8 complete. As of 2026-07-06, on this machine:

- Vitest: **95/95 green** (Tier A exact fixtures incl. the hand-verified
  worked example; Tier P properties against the real engine; Tier B
  differential goldens incl. three full-ANC specs and the view-lifecycle
  leak test; perf budgets frozen 2026-07-06 on the first CI measurement
  per the BUILD_PLAN 3.4 provisional carve-out).
- Playwright: **11/11 green** (WASM smoke, D1–D4 scenarios, minimal-host —
  each against `vite dev` and the production build where applicable).
- `tsc --strict` and eslint clean; coverage: pivot-core **96.8 %** (gate
  ≥ 95 %), pivot-react **88.7 %** (gate ≥ 85 %).
- Oracle `--check`: **29 golden files byte-identical**.
- One deliberate deviation from the original plan text, resolved with
  human approval and zero golden changes: engine `median` needed dedicated
  is-not-null views plus a float cast to match pandas exactly (see
  ENGINE_NOTES.md).

## Provenance & citation

ANC Mozambique trial data © its original investigators; see the About page
in the app and the original repository for citation details. This tool
displays descriptive aggregation only — no inferential statistics.
