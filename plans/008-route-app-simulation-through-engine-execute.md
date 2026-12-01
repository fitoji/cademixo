# Plan 008: Make App simulation use the versioned engine port

**Status:** DONE (2026-12-01) · **Priority:** P1 · **Effort:** M · **Risk:** Medium · **Baseline:** `d43cb6be94e15c4111df8eccce967240a1676056`

Run the existing App start/stop and simulation-step flow through `load` → `simulate` on an injected executor. TypeScript remains the default. Prove that the actual UI can start, render one step, and stop with a fake that implements only `execute`. Do not connect the Rust binary, change protocol v1, or select a UI stack.

## Preflight and current behavior

- Start from the baseline `main` tree or an up-to-date authorized base in an isolated branch. Run `git diff --stat d43cb6b..HEAD -- app/src/engine app/src/ui/App.tsx app/test app/e2e/editor-smoke.spec.ts` and validate the anchors below if there is drift. Do not mix in the unmerged headless Rust work: this plan depends on the existing v1 types, not on the Rust branch.
- Use a supported Node version (`app/package.json` requires `>=24.22.1` at the baseline). Run the TypeScript contract and browser smoke commands below before changes; capture pre-existing failures by name.
- `app/src/ui/App.tsx` builds `built` from the full document and open protection IDs, reusing the existing document `Network`. The stopped footer and start guard both use the same result. App then derives device metadata from `built.circuit.devices`, calls `runSimulation` in the step calculation, and derives flow and motor directions via separate synchronous helpers.
- `app/src/engine/facade.ts` already builds `load` and `simulate` requests. On a successful load, `CircuitSnapshot.devices` carries IDs, kinds, parts and timer metadata. `SimulationResult` already supplies energized/closed IDs, loads, stability, oscillation, faults, motor directions and flow. Keep the existing wire format and map those DTOs to UI values at the boundary. `Engine.buildCircuit` still exposes `BuiltCircuit`; this plan need not remove that legacy method from other clients.
- Load the project React best-practices and modern-web-guidance skills before editing client code. Use `app/test/engine-contract.test.ts` for existing fake/request conventions and `app/e2e/editor-smoke.spec.ts` for App smoke conventions.

## Cut 1 — Prove the request lifecycle without React

1. Add a narrow session coordinator under `app/src/engine/` that depends on `Pick<Engine, 'execute'>` or an equivalent execute-only port. Reuse the facade builders where possible. Do not introduce a new wire schema or require `buildCircuit` on the fake. Add deterministic tests with deferred promises, no timing sleeps.
2. Load with the document records and the exact open protection IDs. A document replacement/edit or a changed set of open protection IDs invalidates that load; selection and camera changes do not. Use monotonically increasing load revisions, distinct request IDs and a run generation. `simulate` may run only after a successful load for the exact active revision. Do not rely on the current TS runtime rejecting future revisions: its stale check only rejects older ones.
3. Keep requests ordered per executor because `load` changes its internal state. Do not allow overlapping loads to replace the current engine state out of order. Check protocol, request ID, revision, expected op and active generation before applying a reply. Stop/restart and document changes invalidate old simulation results even if they complete later. A failed load never unlocks a step against a previously loaded circuit. Handle rejected promises as well as `ok: false`; do not turn transport failure into a claim that the drawing has no supply.
4. Prove the normal order (`load` → `simulate`), one accepted reply, no step before successful load, no extra load for selection-equivalent inputs, error handling, and late responses after stop/restart or document change. Preserve meaningful input transitions; coalescing redundant ticks must not silently drop a press followed by release or advance latch state from an unaccepted result.

**Gate:** new coordinator tests and existing v1 contract tests pass. No App behavior changes in this cut.

## Cut 2 — Wire the real App flow

1. Give `App` a narrow injection seam for the executor while keeping the default TS executor stable per application instance. Dispatch from the event/effect/session boundary, not from `useMemo` or render. Keep audio unlocking in the real user gesture. During pending load/start, avoid duplicate starts and keep Stop effective.
2. Use the load snapshot for device IDs, timer and two-throw metadata; use the accepted simulation result for fault handling, motor direction and current flow. Keep timer progression and retained energized state based on the last **accepted** step. Preserve fault stop, visual highlighting, timer/pulse cleanup, changeovers, protection reload, and existing start/stop feedback. Keep the document's editor validation and prior simulation-fault marker separate from engine request state.
3. Preserve the stopped supply indicator and rejection on a drawable circuit with no supply: correlate the load result to the current document and do not show “no supply” for a pending or failed transport request. Reuse the current load snapshot on Start when still valid. Avoid duplicating load/build work or losing the existing full-document network reuse on the default TS path; any in-process optimization must stay behind the TS adapter and outside v1. If keeping behavior or the measured baseline needs a new protocol field or a second circuit build, stop and report rather than adding an undocumented fallback.
4. Add an App-level test with the execute-only fake: start from the real button/keyboard path, hold the load promise, show no simulated step until resolution, then render the fake step and stop before a delayed response arrives. Assert calls and visible output so a hidden synchronous TS fallback cannot make the test pass. Keep the TS default browser smoke for start/stop, a switch or protection change and a fault; record baseline failures separately.

**Gate:** App start/step renders from v1 DTOs without `BuiltCircuit`, `buildCircuit`, `runSimulation`, `currentFlow` or `motorDirections` helpers on that path. Browser/default tests and the fake prove that both runtimes use the same App flow; editor and canvas behavior remain unchanged. Compare the same production move trace against baseline and report if load/build counts or release latency regress reproducibly.

## Commands and delivery

From repository root:

```sh
pnpm --filter electro-simulador exec node --test test/engine-contract.test.ts
pnpm --filter electro-simulador exec node --test test/simulation-session.test.ts
pnpm --filter electro-simulador exec tsc --noEmit
pnpm --filter electro-simulador test
pnpm --filter electro-simulador exec playwright test e2e/editor-smoke.spec.ts
```

The named session test applies after cut 1. Run the new App fake browser test too if it lives in its own spec. Use the existing `PREVIEW_TRACE=1` harness and equivalent production fixture/environment for the move comparison; record commands, counts and before/after results. Do not mark the plan done if a new gate fails or if the fake test only exercises the facade.

Scope: `app/src/engine/`, `app/src/ui/App.tsx` and a narrowly scoped App binding if needed, focused tests and this plan's completion notes. No Rust/IPC/WASM, renderer, Canvas changes, persistence, protocol version changes, or unrelated test fixes. If either cut exceeds the review budget, stop and report measured scope. No commit, push or PR without authorization. The subsequent Rust adapter is a separate plan.

## Result (2026-12-01)

Cut 1 — `app/src/engine/simulation-session.ts` (new): coordinator over `Pick<Engine, 'execute'>`; reuses the facade builders (`buildLoadRequest`/`buildSimulateRequest`); no wire change. It serializes commands per executor, assigns monotonic revisions, request ids and a run generation (epoch), and accepts a `simulate` only after a successful `load` of the exact active revision. `stop()`/new loads invalidate the run, a failed load never unlocks a step, and a rejected promise is reported as transport failure (never as “no supply”). `ensureLoad` caches by document + open-protection key. Tests: `app/test/simulation-session.test.ts` (10 cases, deferred promises, no sleeps).

Cut 2 — `app/src/ui/App.tsx`: the App no longer builds a circuit or runs the solver. Start/stop dispatch through the session; the step consumes the accepted `SimulationResult` and the loaded `CircuitSnapshot` (device/timer/two-throw metadata). Timer progression and retained energized state read the last **accepted** step; the fault effect still stops the run, opens the dialog, highlights the marker and clears pulses/changeovers/protections. `toSimulationFault` (exported by the engine) maps the wire fault to the domain type used by the UI. When the open-protection set (or the document) changes during a run, the effect re-runs `ensureLoad` before simulating, so the circuit is rebuilt instead of simulating against a stale load. Start is guarded against duplicate starts and against resuming after a stop during a pending load (epoch guard). The footer supply indicator and the no-supply rejection now correlate with the accepted load, not with a pending/failed request.

Network reuse stays behind the TS adapter: `TypeScriptEngine` accepts an optional `network` provider; `App` feeds it the document network through a ref. Covered by two new tests in `app/test/circuit-network-reuse.test.ts` (projection identity when provided, still builds without it).

`app/src/ui/main.tsx`: narrowly scoped App binding — a dev-only `window.__engineExecutor` seam (`import.meta.env.DEV`) so an e2e test can inject an execute-only fake. Production build ignores it. Test: `app/e2e/app-engine-fake.spec.ts` drives the real Space-key path, holds the load, asserts no step until the load and simulate resolve, renders the fake step (3 energized, ids absent from the drawing) and asserts a delayed response after Stop does not reactivate; the call log proves the TS default never ran.

### Verification

| Command | Result |
|---|---|
| `pnpm --filter electro-simulador exec node --test test/engine-contract.test.ts test/simulation-session.test.ts test/circuit-network-reuse.test.ts` | 23/23 pass |
| `pnpm --filter electro-simulador exec tsc --noEmit` | clean |
| `pnpm --filter electro-simulador test` | 1034/1034 pass (`parse-perf` is timing-flaky under full-suite load; passes isolated — pre-existing) |
| `pnpm --filter electro-simulador exec playwright test e2e/simulation-fault.spec.ts` | 3/3 pass |
| `pnpm --filter electro-simulador exec playwright test e2e/app-engine-fake.spec.ts` | 1/1 pass |
| `pnpm --filter electro-simulador exec playwright test e2e/editor-smoke.spec.ts` | 28 pass, 2 fail — pre-existing: `starts with the first sample loaded` and `saving successfully before opening through the file input downloads the dirty document` fail on the clean baseline too (verified by stash) |

### Trace comparison (production move, `PREVIEW_TRACE=1`, 5 runs)

| Metric | Before | After |
|---|---|---|
| move p95 / mean | 33.4 / 21.4 ms | 33.3 / 18.4 ms |
| network builds during move | 0 | 0 |
| release `circuito` builds | 2 (~600 ms) | 0 |
| release domLatency | 3258–3317 ms | 2561–2799 ms |

No regression: release latency improved ~600 ms per run because the App no longer rebuilds the circuit synchronously on every committed move; `sim` work is absent from the move/release path.

### Deviations

- The App-level fake test uses the dev-only `window.__engineExecutor` seam in `main.tsx` (allowed as “a narrowly scoped App binding”); no renderer, Canvas, persistence or protocol change.
- NOT committed/pushed: the working tree holds the change, per the plan’s delivery rule.
