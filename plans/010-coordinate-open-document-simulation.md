# Plan 010 — Open independent CAD documents and navigate their sheets

**Start now:** verify the existing document tabs and save boundaries, then give active-document simulation the same ownership. **Do not ship all-documents simulation or cross-document input sharing until the Windows D1 gate passes.** H1/H2 do not block this work; they block any change to cross-sheet electrical behavior.

| Status | Priority | Effort / risk | Depends on | Planned against |
|---|---|---|---|---|
| IN PROGRESS — Cuts 1–3 verified (unit 82/82, e2e 51/51). Cut 4 core implemented (coordinator + shared designator registry, policy a); unit 109/109 + e2e 17/17 open-documents incl. 3 "Simular todos" smoke (start/stop, no-join, view switch). Pending: coupling/8008/6009 e2e fixtures + all-or-none runtime-failure e2e + plan evidence + CI | P1 | L / high (document ownership, save integrity, async simulation) | 008/009 engine/session; preserve delivered 011 panels | Closure checked against `bfc1c42`; original plan against `a163641` |

## Closure handoff

Start the remaining **active-document simulation** work now. Run the **Windows D1 validation** independently; it gates only all-documents simulation. Do not redo the tab or save implementation unless verification exposes a concrete defect.

| Work unit | Owner and next action | Exit evidence |
|---|---|---|
| 010-A — Verify the editor release (Cuts 1–2) | Executor: use `bfc1c42` or its verified successor. Run the existing focused unit/browser gates, then manually open CEJ (two sheets) and a second CAD. Switch tabs with unsaved edits; verify keyboard navigation, independent sheet/view restoration, cancel and dirty close, and save a copy while CEJ's second sheet is selected. | Reopened copy contains both sheets; navigation alone does not write or dirty either file; save/close affects only its owner. Record SHA, browser, viewport, fixtures, and results. Opening multiple CADs alone is not the gate. |
| 010-B — Finish Cut 3 | Executor: add owner-keyed runtime and engine/network factory, then wire the existing Play/Stop and Plan 011 consumers. Keep one active run for now. | Start A, view B, and confirm A keeps running without affecting B. Stop from B. Hold and release both successful and failed replies from A after Stop/restart; neither may update B or stop a newer run. Changing sheets must not reload the same circuit. |
| 010-C — Close D1 on Windows | **Executed 2026-12-09** (CADe_SIMU 1.0.0.1, Windows). All three runs discriminate; results, hashes and named captures are in the D1 evidence index. Outcome: policy (a) chosen — Cut 4 unblocked; see §D1 gate result. | Named captures for every state, including the clean negative control and the dedicated direct-action pair. |
| 010-D — Deliver Cut 4 | Executor, under the chosen policy (a): first implement the all-or-none coordinator with a shared designator registry across independent sessions; then deliver the explicit mode and the verified operator-action plus coil→contact coupling. Keep the incomplete mode unavailable to users between units. | From the real App, switch between two running documents, inspect their independent results, verify the confirmed shared action, then stop both once. Named startup or runtime failure leaves no invisible partial run. |

**Cut 3 status:** implemented in `ce4ff02` — each document gets its own run state and session/network provider from an owner-keyed factory; **Simular documento** runs the selected document, browsing another tab leaves the run with its owner, one Stop stops that run, and stale successful or failed replies are rejected. The focused unit gate passed 82/82 (document-simulation, sheets, simulation-session, recovery, events, pinned-controls, component-connection-rows); the focused browser/e2e gate remains to be run. Preserve unrelated Plan 012 changes in the working tree; verify against a clean agreed target, not a mixed checkout.

### Windows D1 run sheet

Use the [D1 fixtures and evidence index](../docs/pruebas/cadesimu-d1/README.md). Work on copies and record CADe version, filenames and hashes, active document, mode, supply settings, Run state per drawing, and evidence filename for each observation. Repeat any result used as a rule.

| Run | Setup | Pass condition |
|---|---|---|
| Local controls | Run D0 equal and renamed separately with supply verified (`F0` and `Q1` closed where present). Then run `D1-B-control-local.cad` alone and actuate B's local coil. | D0 equal lights the pilot on ON; renamed leaves it off. B's local coil closes B's contact and lights the pilot. D0 latches: reset between runs and do not require its pilot to turn off when opening `S_TEST`. |
| Isolated A/B, both modes | Open only `D1-A.cad` and `D1-B.cad`; focus A. Run active-only, stop, then run all. Close `Q1` in each relevant drawing; capture OFF → ON → OFF including A's coil and B's contact/pilot. Repeat all mode with `D1-B-renombrado.cad`. | Active-only runs A; all mode runs both; one Stop ends both. While A's coil is visibly energized, B's contact/pilot do not follow it, including with a matching label. |
| Direct actions | Use a separate isolated pair with a representative `S_TEST` and `Q1` in **both** files. If new copies are required, list them and their hashes. Exercise each action in all mode. | Both compatible controls with the same literal tag follow the manual action. This is separate from the coil/contact test: a contact or lamp output is not an operator action. |

If the observations contradict the current decision table or a control cannot discriminate, stop 010-D and revise the compatibility policy. A cropped A coil, extra open control file, or default-skipped test is not a pass. H1/H2 and sheet authoring remain out of scope.

### Close and sign off

- For 010-B use deterministic deferred-executor tests first, then the focused App and pinned Rust gates under Cut 3. Preserve TypeScript as the default. Keep the engine v1 protocol, solver, and file formats unchanged.
- For 010-D test immutable Run membership, one Stop, per-document faults, the policy (a) coupling scope, and no operator propagation in active-only mode or for empty/different tags or incompatible control kinds. The proven scope from D1: `8008` maintained switches share position across documents; `6009` breakers do not; same-named coils/contacts are electrically linked inside one CADe run. `8000` momentary was not proven for cross-document position. A document opened later joins only after explicit Stop and restart.
- Record exact commands, counts and any baseline-only failures. Run `pnpm test`, `pnpm test:e2e`, `pnpm build`, and `git diff --check` as specified below. If Chrome or the pinned Rust binary is unavailable, state which gate did not run; do not mark it green.
- Once implementation, evidence and final gates are complete, update this plan and the index to DONE. Until then, report which work units are verified. No commit, push, or PR without explicit authorization; keep the existing content-bound review rules.

## Before editing

1. Read repository instructions. Record `git status --short --branch`, `git rev-parse --short HEAD`, and `git diff --stat a163641..HEAD -- app/src app/test app/e2e app/package.json package.json docs/pruebas/cadesimu-d1`. Re-check seams if the target has moved. The planning checkout contains unrelated E2E edits and a 95-line unpublished protocol appendix; do not overwrite, discard, stage or take dependencies on them. Use a clean, authorized target checkout.
2. Run the pre-change baseline below. Add failing behavior tests (RED) before product changes. Keep each GREEN reviewable and do not deliver Cut 1 alone: close/save ownership in Cut 2 is required for the first usable tab release.
3. Agree on a chain or exception before delivery if authored changes exceed the 400-line review budget. No commit, push or PR without explicit authorization. For a completed implementation target reuse a valid immutable receipt or explicitly start a bounded review per repo rules; at authorized pre-commit/push/PR validate that same receipt with native `gentle-ai review-validate`, never reopen review there. Stop on denial. Conventional commits only, no attribution trailers.

## Observable contract

- A **document** is one open file or untitled drawing with one editor history and, when needed, its own engine session. A **sheet** is an existing page inside that document. Selecting it changes the view, not the file, undo history, or simulation run. Simulate the whole document, including its non-visible sheets.
- **Archivo → Abrir…**, drop, **Nuevo**, and **Ejemplos** open a new tab; previously open documents remain untouched. Opening two files successively is enough for the first release. Show an active tab and a clear unsaved marker per tab. Two distinct files may have equal basenames, equal contents, or colliding internal IDs.
- Close uses **Guardar / Descartar / Cancelar** on that tab only. Opening and switching do not discard or save. Saving writes the entire originating document, never only its visible sheet. Preserve `.cad`/`.cade` round-trip, `.mixo` wrapping, file-handle ownership and verified saves.
- Keep the existing **Hojas** picker in both layout orientations, all four styles, Plan 011 panels, and **Ver → Tabla de conexiones**. No per-sheet Simulate, sheet creation/deletion/reordering/automatic numbering, cross-document paste or wiring, persistent workspace restoration, faux MDI windows, or format changes. Page-format and per-trailer edits are separate work: do not redirect title writes based on the displayed sheet.

## Evidence: observed, inferred, and pending

| Evidence | What it establishes | Decision |
|---|---|---|
| [Simulation report](../docs/reportes/informe-simulacion-multiple-cadesimu.md), §§ 1–4 | CADe_SIMU V4 on Windows offers active-document (default) and all-open-document modes. The observed Run display changed for one vs both drawings, with one Play/Stop control and no per-sheet mode. CEJ has two sheet-title records and hand-entered numbering. The GUI is not evidence of an internal clock. | Implement tabs and local sheet navigation now. Keep active-document simulation as default. |
| H1/H2 | Repeated names in CEJ and general literal designator evidence do **not** prove cross-sheet propagation in the controlled H1 setup. Coincident drawing coordinates do not establish cross-sheet wires; controlled H2 is unexecuted. The local protocol appendix is a prescription, not an observation. | Preserve existing document-level apparatus grouping and sheet-local coordinates. Any electrical change needs separate scope and controlled H1/H2. |
| [D1 fixtures and evidence index](../docs/pruebas/cadesimu-d1/README.md) | **Executed 2026-12-09 on CADe_SIMU 1.0.0.1** with pixel verification. Local controls: D0 latches, renamed does not; B's local coil→contact→pilot latches. Active-only runs A and leaves B editable. All mode: A's `-K_TEST` coil closes B's `-K_TEST` contact and lights B's pilot (repeated twice); the renamed `-K_OTRO` contact stays open. Direct actions: `S_TEST` (`8008`) follows the remote action both ways; `Q1` (`6009`) does not. | **Operator actions and solver state are both shared by literal designator** for coils/contacts and 2-terminal switches; multi-pole breakers stay per-instance. This contradicts the Cut 4 premise of independent, non-communicating sessions. **Policy (a) chosen 2026-12-09:** model the shared designator registry; Cut 4 is unblocked. |
| [Sheet-size report](../docs/reportes/informe-tamano-hoja-cadesimu.md) | Format and custom dimensions come from particular trailer fields; this is page-format evidence, not sheet CRUD or simulation evidence. | Leave format and serialization rules unchanged. |

## Code to preserve and build on

| Seam | Current behavior at planning |
|---|---|
| `app/src/ui/App.tsx:303–333,611–724,1002–1047,1154–1194` | App owns one document, editor and session. `openText` replaces everything and stops the previous run (Plan 011); picker/drop already validate content. Sample startup also calls it. `display.records.slice(sheet.startRecord, sheet.endRecord)` selects canvas records; simulation loads `project.records` for the whole document. |
| `app/src/editor/state.ts:70–116`; `app/src/model/project.ts:124,128–137,311–357`; `app/src/editor/network.ts:85–89` | Keep `EditorState` (text, past/future, selection, dirty). `buildProject` owns title-derived sheet ranges, including trailing records after the last title; serialization preserves raw bytes. `netKey(sheet,x,y)` and `cableKey(sheet,cable)` are sheet-qualified; `apparatusKey` preserves nonempty designators literally. |
| `app/src/ui/Palette.tsx:159–169,303–322`; `app/src/ui/Canvas.tsx:205,241–315` | Both palette orientations already have a sheet control. Canvas view (x/y/scale) is currently component-local. App reads the **last** trailer across whole text for its title layout (`App.tsx:1177–1184`, `app/src/model/title-block.ts:78–84`), not necessarily the visible sheet's trailer. Do not introduce any new title-write behavior. |
| `App.tsx:744–858,870–991,1060–1101`; `app/src/ui/save-coordinator.ts:10–22,31–39,64–77` | Verifies exact bytes before writes; native save has recovery, re-read, and sidecar behavior. Four outcomes: `confirmed`, `download-started`, `cancelled`, `failed`. Current refs and closures represent the only active document. Carry ownership through native write, download, Save As, sidecar picker/writer, and save completion. |
| `App.tsx:1370–1437,1719–1799`; `app/src/engine/simulation-session.ts`; `app/src/engine/runtime.ts` | TypeScript engine is default; `ensureLoad` → `simulate` guards revision/epoch. Network provider points at one ref. Preserve Plan 011's event log, per-run ends, revision-checked Locate and pinned controls (`App.tsx:381–400,1972–1977,2285–2287`); per-document views must not exchange these even for byte-identical drawings. |

## Commands

Use Node **>=24.22.1**, pnpm **12.15.0**, and the existing Playwright **Chrome** project. `app/package.json` is named `electro-simulador` at `a163641` and `cademixo` on local `origin/main` at `2e250c4`; use root scripts or the `cd app` commands below instead of hard-coding a package filter. Main also changes Simu 10501 origin handling in model/Canvas; preserve that if present. No package lint script.

| Purpose | Root command (exit 0; new tests must actually run) |
|---|---|
| Dependencies, if missing/authorized | `pnpm install --frozen-lockfile` |
| Pre-change focused unit baseline | `(cd app && pnpm exec node --test test/sheets.test.ts test/mixo-open.test.ts test/save-coordinator.test.ts test/save-flow-parity.test.ts test/simulation-session.test.ts test/simulation-session-recovery.test.ts test/connections.test.ts test/simulation-events.test.ts)` |
| Pre-change focused browser baseline | `pnpm test:e2e e2e/editor-smoke.spec.ts e2e/mixo-safe-save.spec.ts e2e/component-shortcut.spec.ts e2e/app-engine-fake.spec.ts e2e/simulation-fault.spec.ts e2e/simulation-panels.spec.ts` |
| Final | `pnpm test`, `pnpm test:e2e`, `pnpm build`, `git diff --check` |
| Engine cut verification | With an existing trusted, pinned absolute engine binary, set/export `ENGINE_HEADLESS_BIN` and run `(cd app && pnpm exec node --test test/rust-engine-real.test.ts)` and `pnpm test:e2e e2e/rust-opt-in.spec.ts`. If unavailable, report the real-binary gates blocked, not passed by the default skips. |

## Ordered delivery cuts

### Cut 1 — Prove document ownership and sheet navigation

- Write `app/test/open-documents.test.ts` first; create a small pure collection in `app/src/ui/open-documents.ts` and a visible accessible tab bar in `app/src/ui/DocumentTabs.tsx`. Mint one opaque runtime `DocumentId` per open instance. Store `EditorState`, name/mode, bindings and handles, active sheet and viewport per document, and select/update by explicit owner. Keep derived projects out of the store. Clamp unavailable sheets and remember the last selected sheet and viewport when revisiting a tab. Wire the existing `Palette` and `Canvas`; restore a saved view, never inherit the previous document's transform. Use labelled tab controls, selection state, keyboard traversal, and a separately operable close control.
- Use one validated append path for file input, File System Access picker, drop, examples and new drawing. Cancellation/invalid rejection keep tabs and import recovery unchanged. If two native selections are demonstrably the same writable filesystem entry, focus its existing tab instead of creating competing writers. Never infer identity from basename or content hash; fallback files do not acquire a shared writable handle. `Nuevo` creates an independent blank drawing; closing the final clean tab returns to a usable blank view without restarting the example.
- Temporary guard for this internal cut: a pending/active run or pending save blocks tab transfers (switch/open/new/close) with an instruction to complete/Stop first; sheet navigation remains available. Do not silently stop a run or allow the old save callbacks to target another document. Dirty close leaves the tab open until Cut 2. On sheet/tab changes cancel drag/placement transients and prevent a hidden-sheet selection or delayed drag event from acting on the visible sheet. From the first cut, store stopped event history and pinned controls by `DocumentId` and keep Locate markers owner- and revision-qualified. Do not render A's previous event log or controls in B, even before Cut 3 moves the live observer to per-document sessions.

**Gate:** `(cd app && pnpm exec node --test test/open-documents.test.ts test/sheets.test.ts)`, then `pnpm test:e2e e2e/open-documents.spec.ts`. Prove CEJ two sheets + a second file, independently selected page/view and undo/redo history, unchanged bytes/dirty when navigating, same basename/different records, repeated untitled tab, cancellation and invalid import. Use `app/test/fixtures/{inversion-giro-cej.cade,marcha_motor.cad}` via real UI.

### Cut 2 — Own save and dirty close by document

- Extend `app/src/ui/save-coordinator.ts` and the App save workflow rather than adding a second path. Capture source ID, monotonic content/bindings revision, save sequence, file name/mode/handle and immutable binding data **before** picker/other await. Carry this owner through native file write, Save As, sidecar, download, and completion reconciliation. A pending picker completion applies only to its source tab and captured revision, not the selected tab or a new ID with the same name/text. If source/revision was superseded before writing, stop. A write already underway may finish its captured destination, but only a verified current source response can adopt handles or mark source clean. Prevent Save As/sidecar from overwriting an entry owned by another open tab; if ownership cannot be proved for a potentially shared destination, do not overwrite. Preserve verified bytes, recovery and same-destination write ordering.
- Move the unsaved-data guard from destructive replacement paths to dirty close. **Guardar** closes after a confirmed save of the unchanged target. For `download-started` explain the download is unconfirmed and require explicit confirmation before dropping the in-memory document. **Descartar** closes only the named target; **Cancelar**, failed/cancelled save, or edits after save capture leave it open and dirty. On active close choose the next right tab, else left; closing a background tab never changes the active tab. Recheck owner/revision after every confirmation/await. Remove the save-related tab transfer guard only after the async safety tests pass.
- Replace tests that previously asserted a dirty-open prompt with append-preserves-dirty cases plus dirty-close cases. Keep single-file picker/no-data-loss and native safe-save coverage. With deferred picker/writer test doubles, assert exact destination bytes/bindings and which tab is clean.

**Gate:** `(cd app && pnpm exec node --test test/open-documents.test.ts test/save-coordinator.test.ts test/save-flow-parity.test.ts test/save-adapter.test.ts test/mixo-open.test.ts)`; `pnpm test:e2e e2e/open-documents.spec.ts e2e/editor-smoke.spec.ts e2e/mixo-safe-save.spec.ts e2e/component-shortcut.spec.ts`. Test saving A with B active at completion, cancellation, failure, download confirmation, dirty close, edits while pending, same basename/identical initial bytes/overlapping record IDs, and no loss of mixo, recovery or sidecar ownership. Manually save a copy of the CEJ fixture while its second sheet is shown; the copy must include both sheets.

### Cut 3 — Keep active-document simulation with its owner

- Introduce `app/src/ui/document-simulation.ts` and `app/test/document-simulation.test.ts`. Each document gets its own executor/session and committed Network provider, allocated on demand. Move run token, revision, accepted frame, clock/pulses/timers, faults, Plan 011 log/Locate, and pinned control ownership out of a global active-file slot. App and Canvas consume only the selected entry's frame. Session revisions may match numerically; acceptance also checks document and run identity. Never multiplex a mutable execute-only engine across concurrent documents; preserve injected single-document tests and use an owner-keyed factory seam for independent sessions, not a production engine selector.
- **Simular documento** starts only the selected document by default. Browsing another tab leaves Run attached to its owner; mark running tab and provide one accessible Stop action aimed at that run, not the displayed tab. This cut permits only one active run; stop before starting a different one. Closing the running owner needs explicit Stop first; navigating its sheets neither reloads nor restarts it. Fault/transport errors are distinct and source-labelled even in the background. Audio/visual/event behavior must match the existing single-file flow.
- Reject stale successful **and failed** continuations: an old result is a no-op, not `setRunning(false)` on a newer run. On owner close invalidate its session and cancel its timers. Plan 011 visibility stays global, but logs, pins, and Locate only resolve for the owning document and revision. Virtual controls never activate another tab. Preserve the global table's current sheet scope and selected-component topology from the matching committed document.

**Gate:** `(cd app && pnpm exec node --test test/document-simulation.test.ts test/sheets.test.ts test/simulation-session.test.ts test/simulation-session-recovery.test.ts test/simulation-events.test.ts test/pinned-controls.test.ts test/component-connection-rows.test.ts)`; then `pnpm test:e2e e2e/open-documents.spec.ts e2e/app-engine-fake.spec.ts e2e/simulation-panels.spec.ts e2e/simulation-fault.spec.ts e2e/connections-table.spec.ts` plus engine-cut verification above. Use held fake replies and manual clock; prove no extra load on sheet change, no shared provider, no wrong-tab result/action, and original single-document flow with real TypeScript.

### Windows D1 gate — Required before Cut 4, not before Cuts 1–3

1. Record exact CADe version, filenames/hashes and drawings, not just global Run. Work on copies. Run D0 equal and renamed controls (the existing D0 is latched, so reset between states as needed or use a corrected non-latching pair with new hashes); prove a valid ON positive and a renamed negative, not false OFF reversal. Run `D1-B-control-local.cad` alone: prove local coil → contact → pilot with supply and return verified. Close all control files before opening the D1 A/B pair. Confirm `F0` where present and `Q1` in the relevant drawings.
2. Open **only** `D1-A.cad` and `D1-B.cad`; with A focused, run active-only, then all mode. Capture both drawings for OFF → ON → OFF, A's actual coil, B's actual contact/pilot and each Run status. Record single Stop. Repeat with `D1-B-renombrado.cad` in place of B. Separately demonstrate direct operator propagation on `S_TEST` and `Q1` in an isolated two-file fixture where each representative device exists in both files; do not rely on the D0 accidentally open run or a cropped drawing. Repeat any result used as a rule.
3. Pass only if local positive and renamed controls are valid, active-only limits Run to A, all/Stop is reproducible with both drawings, operator action repeats while B's output does not follow A's coil, and evidence is attached/reviewed. If output coupling is observed, a control fails, or observations are ambiguous, leave Cut 4 blocked and revise the proposed policy. H1/H2 use their own controlled reference variants and do not authorize any cross-sheet change in this plan.

### D1 gate result — 2026-12-09

Executed on CADe_SIMU **1.0.0.1** (Windows) over byte-identical copies of the six fixtures (hashes match the evidence index). Every capture was read back through pixel histograms of the coil border and the lamp fill, not by eye. Full detail, filenames and the operational notes are in the [D1 evidence index](../docs/pruebas/cadesimu-d1/README.md).

| Run | Observed |
|---|---|
| Local controls | `D0-control` OFF→ON→OFF-post ends **latched** (coil border red, pilot green with `S_TEST` open). `D0-control-renombrado` lights on ON and **drops** on OFF-post. `D1-B-control-local` latches from a held press of `S1`. |
| Isolated A/B, active-only | Only A runs (coil `-K_TEST` energized, `H3` green). B stays in **Edición**: a click selects `F0` with a marquee instead of actuating it, and its pilot stays off. One Stop returns both to edit. |
| Isolated A/B, all mode | With A OFF, B is off. With A ON, B's `-K_TEST` contact **closes**, its local `-K_X` coil energizes and `H_TEST` lights — without touching B. Repeated twice. Negative control with `D1-B-renombrado` (`-K_OTRO`): contact open, pilot off. |
| Direct actions | Dedicated pair `D1-A` + `010C-directa-B.cad` (copy of `D1-B` with `8000#S1`→`8008#S_TEST`; SHA-256(16) `ABE38146FA4A71F8`). `S_TEST` closes and opens in B when actuated in A. `Q1` opened in A twice: B's `Q1` stays closed. |

**The stated pass condition was not met.** The gate asked that "B's contact/pilot do not follow A's coil, including with a matching label"; B's contact *does* follow it, and the renamed control proves the link is the literal designator. The gate therefore **contradicts** the decision table instead of confirming it.

What CADe actually does in all-documents mode — one network keyed by literal designator, not independent sessions:

- a coil in one document drives a same-named contact in another (renaming the contact cuts the link);
- 2-terminal maintained switches (`8008`) share their position across documents, in both directions;
- multi-pole breakers (`6009`, with the `8018` auxiliary) keep per-instance state — four observations, no coupling;
- a resident local latch in B keeps its own state once started (B's `-K_X` contact holds after A returns to OFF).

Consequences for Cut 4 — the current design must not be implemented as written:

- A coordinator of *independent* sessions with "no output sharing" would behave differently from CADe. Parity needs either a shared designator registry across session boundaries or an explicit, documented divergence.
- Operator propagation must be specified per device kind: `8008` maintained switches propagate; `6009` breakers do not. `8000` momentary switches were used for the local control but were not proven for cross-document position.
- Coil→contact coupling must be modelled, or excluded by an explicit product decision — it is observed and reproducible, so silence would be a false claim.
- Policy options to choose before any code: (a) reproduce CADe with a shared registry; (b) reproduce the safer subset (operator actions only, no solver coupling) and document the divergence; (c) drop Cut 4 from this plan.
- **Decision 2026-12-09: option (a)** — reproduce CADe with a **shared designator registry** across session boundaries. Model the coil→contact coupling by literal designator; share `8008` maintained-switch position in both directions; keep `6009`/`8018` breakers per-instance; keep local latches resident in their own document.

H1/H2 remain untouched by this result.

### Cut 4 — Coordinate all open documents (unblocked: policy (a), shared designator registry)

- Add **Simular todos los documentos** as an explicit alternative to **Simular documento** under the chosen policy (a): full parity with CADe through a **shared designator registry** across the participating documents. Freeze participant IDs at Start; new tabs do not silently join, and participating tabs cannot be edited or closed until Stop. Use one coordinator over independent sessions plus the shared registry. Start all-or-none: every participant must load successfully before any step is published. Startup/runtime failure stops the set, labels the owning failure, preserves affected logs for inspection and rejects stale replies. Stop all once; a browser-side tick is a product choice, not a claim about CADe's clock internals.
- **Cross-document solver coupling:** the coordinator maintains a literal-designator registry of coil/contact state across participants. A coil energized in one document drives same-named contacts in the others (renaming cuts the link); local latches keep their own state; `6009`/`8018` multi-pole breakers stay per-instance. Do not concatenate networks or wires: only the designator registry crosses document boundaries.
- **Operator propagation:** emit one ordered operator **state assignment** (not replayed toggles) per direct maintained-switch (`8008`) action, matching a nonempty literal designator and compatible kind within the participant set. No trimming/case-folding, blank labels, momentary pulses beyond the proven kind, or template extrapolation. Resolve inside each destination against the shared registry.
- Expand `document-simulation.test.ts` and `open-documents.spec.ts` for actual Run membership, all-or-none startup, late failure/stop, view switch, shared designator coupling (coil→contact, `8008` position), blank/incompatible/different name negatives, and `6009` per-instance negatives. Use reviewed fixture copies and keep real TypeScript and pinned Rust parity green; no new solver/protocol/packaging.

**Gate:** rerun Cut 3 and final commands with the D1/negative assertions, then record two-tab live evidence for A-only, all, individual Run, one Stop, separate outputs and no silent inclusion of a later opened tab.

## Boundaries and completion

- **Write scope:** the named App/Canvas/Palette, document UI/ownership modules, save coordinator and their focused tests/fixtures. Keep Plan 011 helpers where possible. No edits to unpublished reports, parser/serialization, engine protocol/solver, symbol geometry, package metadata or unrelated tests. If current last-trailer layout makes sheet UX misleading, document that separately; do not claim page-format or title-edit correctness here.
- **Stop** on material drift, unverified save/write safety, wrong-document effect, or blocked verification. Report exact scope and error; a missing Chrome/real engine binary is not a passing runtime gate. Do not turn pending H1/H2/D1 outcomes into baseline expectations.
- **Editor release complete:** Cuts 1–2 pass and two-document/two-sheet manual evidence is recorded. Include browser, fixtures and viewport; verify keyboard tabs, edits isolated, sheet restoration, cancelled/dirty close, and unchanged on-disk bytes for navigation-only actions. At stage completion record exact commands/outcomes, changed files, and remaining gates in the plan index; do not mark the entire plan DONE while Cut 4 is blocked.
- **Full plan complete:** Cuts 1–4 verified, D1 evidence reviewed, sheet/network semantics unchanged, existing Plan 011 workflow passes, full verification clean, and delivery receipt valid if publication is authorized.
