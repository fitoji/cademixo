# Plan 007: Prove one electrical case in Rust without a GUI

**Status:** DONE (2026-11-30) · **Baseline:** `d43cb6be94e15c4111df8eccce967240a1676056` · **Risk:** Medium

Deliver a headless Rust prototype that handles `load` and `simulate` for one existing electrical scenario and matches the TypeScript engine's versioned responses. React + SVG remains the reference UI; no desktop host, renderer, IPC, or final UI is selected by this plan.

## 1. Establish the baseline

- Start from the released-source `main` tree at the baseline SHA in an isolated branch or worktree; do not build on the older feature branch by accident. Record any intentional baseline change.
- Verify `node --version`, `pnpm --version`, `rustc --version`, and `cargo --version`. If Cargo is unavailable, stop the Rust implementation and report the missing prerequisite; do not silently install a system toolchain.
- Run `pnpm --filter electro-simulador exec node --test test/engine-contract.test.ts`. Record the result along with the current full-suite and browser baseline when available. Identify pre-existing failures by name; do not fix unrelated E2E or timing flakes in this slice. The release attribution, network reuse and Canvas pin reuse already exist at this SHA; do not repeat those changes as sprint work.

## 2. Freeze one TypeScript reference scenario

Use the PR1 scenario exercised by `app/test/engine-contract.test.ts`. Reuse its fixture and request builders from `app/src/engine/facade.ts` to capture a `load`, an idle `simulate`, and one existing energized step. Run the sequence through `TypeScriptEngine.execute` in one session. Also capture the existing `stale_revision` and `engine_not_loaded` cases as negative controls. Keep the original v1 wire shape, request IDs and revisions, and document how to regenerate the expected responses. Use deterministic JSON fixtures; do not hand-author expected electrical values.

Compare the complete responses for supported cases, including discriminators, error codes/details and result fields. Ignore JSON object key order, not array order or missing values. If an energized step requires domain behavior outside the agreed slice, stop and narrow the fixture explicitly rather than returning placeholder results.

## 3. Implement and verify the headless Rust slice

- Use one small crate under `crates/` with a CLI that reads one JSON request per line and emits one JSON response per line. Keep loaded revision and circuit state in the same process across requests; diagnostics go to stderr. Port only the logic needed for the selected scenario. Do not key results off the fixture name or hard-code expected output.
- Add a parity test that runs the same sequence against the Rust executable and compares it with the checked-in TypeScript reference. Include the negative controls. Record exact commands and outputs; `cargo test --manifest-path <crate>/Cargo.toml`, the parity test, and the existing TypeScript contract test must pass.
- Treat this as a conformance prototype, not general v1 parity. `Engine.execute` already uses serializable v1 requests and responses; `Engine.buildCircuit` still exposes an internal `BuiltCircuit`, and `App.tsx` still uses synchronous helpers. Do not change those paths here. Runtime substitution in the UI requires a separate acceptance test proving the app can run against an alternate implementation.

## Done when

- [x] Baseline SHA, toolchain and test outcomes are recorded (`d43cb6b`; rustc/cargo 1.100.1, pnpm 12.15.0). La primera corrida usó node 24.16.0 y se conserva como evidencia; `app/package.json` exige `>=24.22.1`, así que la evidencia válida es node **24.22.2**: `engine-contract` 8/8 y suite 1027/1028, con `parse-perf` (ratio temporal) fallando sólo bajo carga paralela y pasando aislado.
- [x] Rust matches TypeScript for the fixture's load, idle and energized steps and the specified revision errors: `parity.rs` exige igualdad de la respuesta completa en los siete pasos.
- [x] No changes to Canvas, React, save formats, desktop packaging or the v1 wire contract.
- [x] Scope limitations and the separate UI-substitution follow-up are documented in `crates/engine-headless/LIMITACIONES.md`. No commit or push yet.
