# Spec changelog — icebergsim-pivot

Spec changes happen only with explicit human approval (CLAUDE.md, the
inviolable rule). Each entry names its approval document.

## 1.1 — 2026-07-06 · Explorer labeling & edit lock

Approval: `CHANGE_SPEC_icebergsim-pivot_explorer-labeling.md` (the change
spec *is* the human approval). No engine change, no semantics change, no
golden regeneration; S-rules S-1..S-7, `GridModel`, `oracle/`, and
`spec/goldens/**` untouched.

- VIEWS 6.2.1 (new): `specTitle` auto-title and the viewer title mapping
  rule (user-typed titles win; clearing re-enables auto-titling).
- VIEWS 6.2.2 (new): in-grid editing hard-disabled — the config mapping
  forces datagrid editing off on every restore and config change.
- VIEWS 6.6 (new): `<SpecLegend>` self-describing chrome contract.
- SPEC 2.1: loaded datasets are immutable for the lifetime of the session.
- cases.yaml: new Tier-L cases L1–L5 (canonical on commit, inviolable
  thereafter).

## 1.0 — 2026-07-06 · As built (Phases 0–8)

Initial frozen specification set: SPEC.md (BUILD_PLAN Part 2), VIEWS.md
(Part 6), cases.yaml Tiers A/P/B (Part 3), fixture datasets, goldens.
