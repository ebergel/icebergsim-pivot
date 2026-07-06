# CLAUDE.md — icebergsim-pivot

## What this is
Spec-driven build of a Perspective-powered pivot explorer + reusable React pivot components.
`spec/SPEC.md`, `spec/VIEWS.md`, `spec/cases.yaml`, `spec/fixtures/**`, `spec/goldens/**` are the
SOURCE OF TRUTH. Code is a translation verified against them.

## Non-negotiable design rules
- The ENGINE computes; React renders. All aggregation goes through Perspective (@finos/perspective,
  pinned). Components and renderers never aggregate, divide, or derive numbers — `n/N (p %)` is
  three engine aggregates typeset together. Grid shaping reorganizes engine output, no arithmetic.
- pivot-core is pure TypeScript: module-level functions, readonly data, Result-typed errors
  (Ok/Err), no module state, no DOM. tsc strict + eslint stay clean.
- Required semantics S-1..S-7 (SPEC 2.3) are normative. If the engine's native behavior differs,
  ADAPT THE IMPLEMENTATION (expressions, aggregates, shaping) — never the spec or a golden.
- The oracle is pandas ONLY. oracle/ never imports perspective-python and never calls the JS
  engine — that would be a self-confirming test. Goldens regenerate only via
  `uv run oracle/gen_fixtures.py`, only on human-approved spec changes.
- One Table per dataset; Views are disposed. The leak test must stay green.
- Record engine observations in ENGINE_NOTES.md (scratch, NOT source of truth).

## The inviolable rule
NEVER edit a spec file, cases.yaml, a fixture, a golden, an expected value, or a tolerance to make
code pass. Carve-outs (BUILD_PLAN 3.4): A2 freezes on hand-vs-oracle agreement; perf budgets are
provisional until first CI measurement; golden regeneration only through the oracle. If a canonical
case looks wrong, STOP and ask the human with your reasoning.

## Loop discipline
- Phase by phase (BUILD_PLAN Part 5); never advance past a red gate. Phase 0 ends with the WASM
  spike green in a real browser (Playwright) — do not build features on an unproven bundler setup.
- The PostToolUse hook runs the fast suite after every edit; read it, fix, continue. Full suite
  (incl. slow) + coverage + oracle --check at each gate. Commit once per green gate.
- Prefer many small verifiable steps over large leaps.

## Commands
- `npm run check:fast`   (typecheck + unit tests — what the hook runs)
- `npm test` · `npm run test:slow` · `npm run e2e` · `npm run lint` · `npm run build`
- Oracle: `cd oracle && uv run gen_fixtures.py [--check]` · `uv run convert_anc.py`
