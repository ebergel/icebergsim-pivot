# ENGINE_NOTES.md — agent scratch, NOT source of truth

Empirical observations about `@finos/perspective@3.8.0`. Verified by running the
engine, recorded so the loop doesn't re-discover them. The spec (`spec/SPEC.md`)
always wins on what the numbers must be.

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

## Phase 0 — Node runtime

- `import perspective from "@finos/perspective/node"` works in plain Node with no
  init calls; `perspective.table(rows)` directly (no `worker()`).
- First `__ROW_PATH__` observation (group_by ["b"], aggregate sum):
  `{"__ROW_PATH__":[[],["No"],["Yes"]], "a":[6,2,4]}` — index 0 is the **grand
  total** (empty path), leaves follow in engine order. Multi-level behavior to be
  verified in Phase 3.
