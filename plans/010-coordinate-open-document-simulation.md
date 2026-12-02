# Plan 010 — Coordinate simulation across open documents

**Status:** TODO
**Priority:** P1
**Effort:** L
**Depends on:** 008 (App simulation through the engine port); 009 (managed executor lifecycle and opt-in Rust test adapter)

## Objective

Add an explicit **Simulate all open documents** workflow without merging files into one electrical circuit. Each document keeps its own records, network, engine session, revision, result, and faults. In that mode, manually operated apparatuses with the same literal designator may receive the same user action, matching the behavior observed in CADe_SIMU. A coil energized in one file must not energize a same-designator contact in another file.

TypeScript remains the default engine. This plan adds document orchestration and verified input propagation; it does not change the v1 engine wire protocol or electrical solver rules.

## Decision from the Windows evidence

The D1 run supports two distinct kinds of state:

| State | Scope in this plan | Evidence / rule |
|---|---|---|
| Operator action on a maintained switch or protection | Broadcast in **Simulate all open documents** to compatible apparatuses with the same non-empty literal designator | CADe changed `S_TEST` and `Q1` in the other open files after a click. |
| Electrical solver output (coil/contact conduction, network reachability, faults) | Local to one document | A's energized `-K_TEST` did not close B's `-K_TEST` contact or light B's `H_TEST`. Never merge cross-file networks or solver state. |
| Sheet geometry, same-coordinate endpoints, equal designators across sheets | No new behavior | H1/H2 have not been verified. Preserve current per-sheet behavior. |

This is an implementation boundary, not a claim that CADe's internal scheduler or solver architecture is known.

## Evidence and remaining evidence gate

Use the exact fixtures and run notes in [`docs/pruebas/cadesimu-d1/`](../docs/pruebas/cadesimu-d1/README.md): `D0-control.cad`, `D0-control-renombrado.cad`, `D1-A.cad`, `D1-B.cad`, `D1-B-renombrado.cad`, and `D1-B-control-local.cad`.

Observed: in **Simulate all**, `S_TEST` and `Q1` actions appeared in multiple open files; B's `-K_TEST` did not follow A's energized coil; `H_TEST` stayed off. The D0 positive control worked with `F0` and `Q1` closed. The initial D1 run had `F0` open, and the later D1 electrical run had the D0 control file open by mistake. The isolated B-local positive control and renamed-contact negative control are still marked unexecuted in the evidence index.

**Before implementing the cross-document input bus**, close those two control gaps and repeat the isolated A/B test with only `D1-A.cad` and `D1-B.cad` open, `Q1` closed in both, A's `S_TEST` toggled OFF → ON → OFF, and both drawings captured. If a positive control fails, stop and correct the fixture or interpretation; do not encode the expected result as a product rule.

## Current application constraint

`app/src/ui/App.tsx` owns one active `EditorState`, one `Project`, and one `SimulationSession`. Its default `TypeScriptEngine` receives a `networkRef` tied to the active canvas/document. `Project.records` already carries sheet identity, and `buildNetwork` keeps coordinate connections sheet-local. Multi-document support therefore needs an explicit document owner and per-document engine/session state; changing `activeSheet` is not opening another document.

## Scope

- Manage multiple independently open `.cad`/`.mixo` documents in the App, with an explicit active-document tab/list.
- Preserve each document's editor history, dirty/save state, file handle/name, active sheet, view state, and simulation state when switching tabs.
- Add **Simulate active document** and **Simulate all open documents** modes. Keep active-document simulation as the default.
- In all-documents mode, coordinate start, scheduled steps, fault/transport reporting, and Stop across documents while running each document through its own `SimulationSession`.
- Broadcast only user-originated maintained-switch and protection state changes, resolved independently against matching non-empty literal designators and compatible input kinds in each participating document.
- Keep Rust opt-in test-only; TypeScript stays the default. Prove the orchestration against execute-only fakes and the normal TypeScript engine; do not add a production Rust selector or bundle a process launcher.

## Non-goals

- No shared network, cross-file wire, cross-file coil/contact linking, shared short-circuit path, or solver state.
- No new sheet connectivity; H1/H2 require their own Windows evidence and a separate plan if behavior changes.
- No broadcast of momentary-button press/release, timers, changeover state, or internal solver outputs in the first slice. Add only after separate evidence and tests.
- No attempt to duplicate CADe_SIMU's undocumented clock, windowing, or process implementation.
- No engine v1 schema, Rust solver, file-format, native-shell, or packaging change.
- No silently changed active-document behavior, data loss on close, or automatic fallback between engines.

## Architecture and invariants

1. **Document identity is not a filename or record ID.** Give every open instance a stable runtime `DocumentId`; two windows/tabs may contain the same path or the same numeric record IDs without sharing state.
2. **One document owns one project and one simulation session.** Construct its TypeScript engine/network provider with that document's own network reference. Never point several sessions at the active canvas's mutable network reference.
3. **All mode is an orchestrator over sessions.** Load each document from its own `records` and `openRecords`; never concatenate `Project.records` across files. Each response is accepted and rendered only for its originating `DocumentId` and revision.
4. **Broadcast operator intent, not solver results.** Represent an input action as a typed event with a monotonically increasing coordinator sequence, input kind, literal designator, and state. Resolve the event into each document's own record IDs. Do not broadcast record IDs or `SimulationResult` values.
5. **No designator means no cross-document broadcast.** Local behavior may retain its existing record-ID fallback, but the coordinator must not invent a shared key from a record ID or filename. Match designators literally; do not case-fold or trim unless a separate compatibility test proves CADe does so.
6. **A failed document is visible and never looks electrically unpowered.** Preserve the existing transport/fault distinction. Startup is all-or-none: if any participating document fails to load, stop/invalidate the successful loads and do not begin stepping. Report which document failed.
7. **Stop invalidates every participating run.** Cancel all document timers/pulses, invalidate every session generation, and prevent late results from changing any tab. A closed document is removed from the coordinator before late work can apply.
8. **The simulation clock is an App coordination choice.** Send the same logical step/time to each successful session and publish results by document; do not claim this recreates CADe's internal tick behavior. A per-document runtime failure stops the all-documents run and reports the failing document rather than silently presenting a partial synchronized run.

## Delivery cuts

### Cut 0 — Close the evidence gap

- Run `D1-B-control-local.cad` with `Q1` closed: prove the local `-K_TEST` coil drives B's contact and `H_TEST`.
- Run the `D1-B-renombrado.cad` negative control; the pilot must remain off under otherwise identical conditions.
- Repeat D1 with only A and B open, each `Q1` closed, and capture OFF/ON/OFF for both documents plus Stop.
- Update the evidence README/report with observed facts only. If any result contradicts the current interpretation, revise this plan before code.

**Gate:** positive and negative controls are valid; the action-broadcast/electrical-isolation result is reproducible.

### Cut 1 — Introduce document ownership without changing simulation behavior

- Extract a small document collection/store from `App.tsx`: stable ID, name/handle, editor state, dirty status, active sheet, view settings, and per-document simulation view state.
- Support opening a second document and switching between documents; preserve edits/history and save to the correct handle.
- Keep all existing simulation commands scoped to the active document.
- Add dirty close/switch guards using existing save/discard behavior. Do not create a second independent unsaved-data pathway.

**Gate:** two files with overlapping record IDs can be opened, edited, switched, saved, and closed independently; existing single-document flows remain unchanged.

### Cut 2 — Per-document simulation sessions and all-documents coordinator

- Add a coordinator that receives the open document IDs and owns run mode/state, start/stop, and step scheduling only.
- Give each document its own `SimulationSession`, executor/network provider, loaded revision, snapshot, result, timers, and fault state.
- Load participating documents independently in parallel; enter running state only after every load succeeds. On any failure, invalidate/stop all and show the document-specific cause.
- On each coordinator step, dispatch one step per document with that document's records and local electrical inputs. Keep each result in its own tab and reject stale/late results after stop, close, document replacement, or revision change.
- Implement one Stop action that stops every participating session and clears momentary pulses/timers for all of them.

**Gate:** fake executors prove load-before-step, isolation, all-or-none start, one-stop-all, revision fences, and late-response safety without sleeps.

### Cut 3 — Broadcast verified operator inputs

- Add a typed coordinator input bus for **maintained switches and protection open/closed toggles only**.
- On an operator action in all-documents mode, emit one event keyed by exact non-empty designator plus compatible input kind. Each document maps it to its local records; each session still simulates its own project.
- Define duplicate-key behavior: same designator and compatible input kind receives the same requested state; incompatible apparatus kinds and empty designators stay local and produce no guessed mapping.
- Keep solver-triggered contacts, coils, lamps, faults, timers, and resulting positions document-local.
- When the active tab changes during a run, the coordinator's participating set and bus remain stable; editing/replacing/closing a participating document invalidates or removes only its owned run according to an explicit tested lifecycle rule (default: stop all before modifying the set).

**Gate:** tests show a same-designator user action reaches other docs, but a coil result never changes another document's contact or lamp. Different designators, empty designators, record-ID collisions, and inactive mode do not cross-talk.

### Cut 4 — User workflow and parity

- Add the active/all mode control to the simulation menu/toolbar with accessible labels and clear per-document Run/Stopped/Failed indicators.
- Make the all-documents mode explicit; do not silently include newly opened files in an already running set. Stop and restart to change membership.
- Use the Windows fixtures as end-to-end coverage: D0 local positive, renamed negative, D1 A/B action broadcast and electrical isolation.
- Keep TS as the default and Rust opt-in unchanged. Run the existing fixed-binary parity suite and, if the test adapter can host independent sessions, exercise the coordinator with two separately managed Rust handles without changing the engine protocol.

**Gate:** user can open two files, run both, see each document's state, observe a shared maintained input action by matching designator, verify no cross-file coil/contact conduction, and stop both once.

## Verification matrix

| Scenario | Expected result |
|---|---|
| Existing single-document simulation | Same load/step/fault/stop behavior as before. |
| Two docs with overlapping record IDs | No state or result collision; each response updates only its `DocumentId`. |
| All-mode startup where one load fails | No document begins stepping; all sessions invalidated; named failure shown. |
| Same literal designator, same compatible maintained input kind | User action is applied to matching local apparatuses in participating docs. |
| Different or empty designator | Input remains local. |
| Same label, incompatible input kind | No broadcast. |
| Coil in A and matching contact in B | B contact/lamp remain governed by B's own local circuit only. |
| Stop while steps are pending, then late replies arrive | No tab is reactivated and no stale result is rendered. |
| Switch active tab during all-mode run | Sessions and results remain document-scoped; no engine/network refargeting. |
| Close/replace a participating document | No late response can update a removed or replacement document. |
| Active-document mode | No cross-document input broadcast. |
| Dirty document switching/close | Existing no-data-loss guard applies independently to each document. |

## Required tests and checks

- Unit tests for document-store identity, close/switch/save isolation, and dirty guards.
- Coordinator tests with deterministic deferred promises/manual clock; avoid sleeps.
- Engine/session contract and network reuse tests; TypeScript remains the default executor.
- App-level Playwright tests for opening two fixtures, switching tabs, all-mode controls, state isolation, and Stop.
- Rust fixed-binary parity and lifecycle tests remain green; no skips for the fixtures required by this plan.
- `tsc --noEmit`, focused Node tests, complete `pnpm --filter electro-simulador test`, and focused Playwright suite. Classify known baseline timing flakes separately; do not fix unrelated failures.
- `git diff --check`; inspect that generated binaries, local fixture changes, and unrelated work are not included.

## Acceptance criteria

- [ ] Evidence gate is closed with valid D1-B positive and renamed-negative controls.
- [ ] Multiple open documents have stable identities and independent editor/save/simulation state.
- [ ] Active-document mode remains behaviorally unchanged.
- [ ] All mode coordinates independent per-document sessions; no concatenated project or shared network.
- [ ] Verified maintained-input actions broadcast by designator and compatible kind only in all mode.
- [ ] Solver outputs and electrical connectivity never cross document boundaries.
- [ ] Startup, stop, faults, close, revisions, and late responses fail safely and are tested.
- [ ] TypeScript is default; engine v1 wire schema and Rust solver are unchanged.
- [ ] Focused and full verification evidence is recorded in this plan before marking DONE.

## Executor handoff

The implementation agent should start by reading this plan, the D1 evidence index, `app/src/ui/App.tsx`, `app/src/engine/simulation-session.ts`, `app/src/engine/runtime.ts`, `app/src/editor/network.ts`, and the existing file-open/save tests. First report the current tree and any unrelated work; do not overwrite or stage it. Execute one cut at a time, prove each gate before proceeding, and stop for plan correction if the Windows evidence contradicts the decision table. Use test-first changes for behavior, preserve TypeScript as default, and do not commit, push, change solver/wire semantics, or broaden H1/H2 without explicit authorization.

## References

- [`docs/reportes/informe-simulacion-multiple-cadesimu.md`](../docs/reportes/informe-simulacion-multiple-cadesimu.md)
- [`docs/pruebas/cadesimu-d1/README.md`](../docs/pruebas/cadesimu-d1/README.md)
- [Plan 008](008-route-app-simulation-through-engine-execute.md)
- [Plan 009](009-recover-executor-and-add-opt-in-rust-adapter.md)
