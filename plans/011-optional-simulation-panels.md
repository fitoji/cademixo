# Plan 011 — Add optional simulation panels to the active schematic

Deliver three independent, opt-in views under **Ver → Paneles**: **Registro de simulación**, **Controles fijados**, and **Conexiones en el Inspector**. Ship the real event log first. Each subsequent slice adds one working panel and its own checkbox; do not expose empty menu placeholders.

> **Before editing:** Read this plan and the current repository instructions. From the repo root, record `git status --short --branch`, `git diff --stat 6fdc5d2..HEAD -- app/src/ui app/src/sim/connections.ts app/src/engine app/src/model/project.ts app/test app/e2e app/package.json app/playwright.config.ts`, and the focused baseline results below. Review overlapping changes rather than overwriting them. If a cited contract has changed, compare it with the current source; stop on a substantive mismatch. Do not copy code or assets from the Lovable prototype.

## Status

| Priority | Effort | Risk | Depends on | Planned at |
|---|---|---|---|---|
| P2 | L, split into three slices | Medium; late-result isolation and input parity are hard gates | 008 and 009 are already delivered; does **not** depend on 010 | `6fdc5d2`, 2026-12-02 |

## Why this matters

Operators can see the circuit's current state, but transient changes disappear: a student troubleshooting an interlock cannot tell which contactor changed first or jump from that observation to the drawing. On a large schematic, returning to a distant start/stop control breaks inspection; finding just one component's endpoints in the full connections table also costs time. These views support those workflows without making every user give up canvas space or changing the meaning of the circuit.

## Current state and reuse points

| Area | Verified source and existing contract |
|---|---|
| Single document | `app/src/ui/App.tsx:275–291,557–584,1085–1098`: one `SimulationSession`, one editor state; `openText` commits replacement including new/open/sample and resets the active sheet. View records are a slice of committed/preview records for the **active sheet**; solver inputs use the whole active document. Changing sheets is not opening another document. |
| Run lifecycle | `App.tsx:1226–1237,1245–1302,1521–1588`: `step` exists only for a running, accepted result. Manual Stop calls `session.stop()` and clears inputs/pulses. Async start and step paths already check epoch/input key; the step's key only holds inputs, and `openText` does not itself stop an outstanding run. Fence this boundary; do not implement a document manager. |
| Events and defects | `App.tsx:1315–1358`: compares consecutive energized/tripped sets for audio and handles real short/earth faults via dialog, Avisos, and canvas marker. A tripped protection is an existing observed state; don't infer an overload or a cause. `app/src/engine/types.ts:99–112` returns discrete states, flow IDs, motor direction and faults, not measured amps/volts/watts or event timestamps. |
| Inputs and navigation | `App.tsx:1655–1758`: both canvas click and component shortcuts use `activateRecord`; clicking a component in simulation can actuate it. `activeSheet`, `fitToken` and `Canvas` view/highlight handling are the starting points for navigation. Existing `highlight` is red Avisos feedback, not a generic selection marker. |
| Identity and topology | `app/src/model/project.ts:61–125`: a record has `id`, `code`, literal `designator`, `raw`, and `sheet`. Literal designators express apparatus grouping, not unique records. `App.tsx:1113–1127` already builds the committed Network for the whole document. `app/src/sim/connections.ts:52–82,234–323` returns circuits → net rows → terminal labels/record IDs/coordinates; only terminals in the **same row** share that net. `ConnectionsDialog.tsx:130` calls it separately for the existing sheet view. |
| Menu and preferences | Copy the existing `MenubarSub` pattern in `App.tsx:2087–2107`, the controlled `MenubarCheckboxItem` in Ver at `:2232–2242`, and the flat, validated storage/store in `app/src/ui/settings.ts:29–83,111–208`. The current `paneles` orientation preference is unrelated. `Inspector.tsx:642+` edits terminal properties, not the selected record's peers. |

Baseline excerpts to anchor changes:

```ts
// App.tsx:1226–1233, 1320–1327 — published state, then observed edges
if (!running || !snapshot || !accepted || !simulationTimers) return null;
// ...
lastEnergized.current = step ? new Set<string>(step.state.energized) : new Set<string>();
if (!step) return;
for (const part of energized) {
  if (!previous.energized.has(part)) cue('bobina energizada');
}
// App.tsx:1751–1754 — do NOT route "Locate" here
// if (running && ids.length === 1 && activateRecord(ids[0]!)) return;
```

Use the Lovable references only to understand the concepts: `app/lovable-project-1d2497ba/src/components/depth-editor.tsx:42–68` for log and controls, and `src/components/light-editor.tsx:35–36` under that same prototype for the selected-record view. The prototype's waveforms, timestamps, measurements, and button data are static. Retain the conventions of `app/PRODUCT.md` and `app/DESIGN.md`: do not put drawing ink on chrome controls or use chrome colors for electrical states.

## Commands and baseline

The root `.node-version` pins **Node 24.22.1**, which satisfies the minimum in `app/package.json`. The root package manifest pins **pnpm 12.15.0**. From the workspace root, activate and verify the pin in the **same shell** that will run the baseline:

```sh
eval "$(fnm env)"
fnm use
node --version
pnpm --version
pnpm --filter electro-simulador exec node --version
```

Expect `v24.22.1` from both Node checks and `12.15.0` from pnpm. `fnm env` initializes the environment; it does not select the pinned version on its own. If commands run in separate non-interactive shells, activate the pin in each shell or use an equivalent version-manager wrapper, and verify the runtime actually used by pnpm. With a different manager, activate the same pin explicitly. If the pin is unavailable and installing it is not authorized, stop before editing and report the versions. A non-fatal engine warning or a passing test run on an older Node does not count as baseline evidence.

Test with the existing Chrome Playwright project; no new dependencies. There is no package lint script.

| Purpose | Command | Expected result |
|---|---|---|
| Dependencies, only if missing and authorized | `pnpm install --frozen-lockfile` | Exit 0, lockfile unchanged |
| Pre-change focused unit baseline | `pnpm --filter electro-simulador exec node --test test/settings.test.ts test/settings-store.test.ts test/simulation-session.test.ts test/simulation-session-recovery.test.ts test/connections.test.ts` | All pass; capture result before any change |
| Pre-change browser baseline | `pnpm test:e2e e2e/app-engine-fake.spec.ts e2e/simulation-fault.spec.ts e2e/component-shortcut.spec.ts e2e/connections-table.spec.ts e2e/theme-menu.spec.ts` | Chrome actually runs all selected tests; exit 0 |
| Unit suite | `pnpm test` | Exit 0, including all new slice tests |
| Typecheck and production bundle | `pnpm build` | Exit 0; runs `tsc --noEmit` and Vite |
| Local visual proof | `pnpm dev` | Vite starts; use its reported URL for the manual smoke below |

For each slice, add focused assertions first and demonstrate RED for product behavior, not a missing file/import or broken browser. Implement the smallest GREEN and rerun that slice and the focused baseline. Use deterministic `node:test` helpers patterned after `app/test/settings-store.test.ts` and `connections.test.ts`. For browser exercises, use DOM locators and fake-executor request/response control (see `app/e2e/app-engine-fake.spec.ts`), not arbitrary sleeps or a new production test hook. Read the repo frontend design, React and modern-web-guidance skills before implementing UI or client-side logic.

## Scope and shared UX

- **Allowed:** `app/src/ui/{App,Canvas,Inspector}.tsx`, `app/src/ui/settings.ts`, and the small new view/helpers named below; add focused `app/test/*.test.ts` and `app/e2e/simulation-panels.spec.ts`, plus a fixture under `app/test/fixtures/` only if existing single/multi-sheet fixtures cannot prove navigation or identity. Update only the plan's index row after accepted verification.
- **Not allowed:** changes to the engine/protocol/solver, CADe format, save/import/serialization rules, global shortcuts, audio semantics, themes, floating `ConnectionsDialog`, Lovable files, or Plan 010. No cross-file or new cross-sheet electrical coupling, changed connection rules, simulated measurements, waveform/timeline editor, replay, speed control, 2.5D, or Windows parity claims. Discovering a required rule change is a STOP, not permission to expand scope.
- **For each delivered checkbox:** default false for fresh, legacy, invalid, or unavailable storage; save only the independent visibility boolean with the existing settings store. Do not put pins, event history, or topology into localStorage, `.cad`, `.cade`, `.mixo`, or a sidecar. A panel's Close button and its checkbox must converge on the same setter; closing one never changes the others.
- **Placement:** one workbench-edge, in-layout host for the event log and pinned controls; unmount it when both are hidden. Connections is a labelled section inside the existing Inspector, not a third canvas panel. Checking its menu item opens the Inspector on its existing properties view; closing the Inspector as a whole does not reset the section preference. Hiding the section does not close the Inspector. Sections must scroll internally and stay keyboard-operable at compact sizes. Use available workbench width to stack edge panels below the diagram if needed. Do not introduce a backdrop, focus trap, or global Escape behavior, or change the floating table. Use theme tokens, visible focus and status text (not color alone). Avoid a live region that announces every event; navigation buttons need explicit names.
- **Shared Locate action, introduced in Slice 1:** resolve exactly one valid committed record matching originating document token and the current drawing revision; use `record.sheet` to set the existing active sheet, then bring the resolved target into view using the existing Canvas view/fit path. If whole-sheet fit cannot make the mark reliably visible, add a small targeted focus token/point to Canvas's existing view logic; do not modify gestures or install pointer listeners. Draw a neutral, non-interactive marker distinct from red Avisos and clear it on document/revision change, user sheet change, or source panel closure. Use component/terminal coordinates from the model/projection, not DOM clicks, selectors by raw designator, or `onSelect`. A target click must never actuate a device, edit selection/content, or overwrite fault feedback. Expose ambiguous/missing/stale targets as text, not deceptive links.

## Slice 1 — Persist visibility and record actual events

1. Add the **Registro de simulación** checkbox plus a small labelled `app/src/ui/SimulationEventPanel.tsx`. Add one flat visibility field to `settings.ts` and corresponding parser/serializer coverage. The checkbox remains available before simulation; render a useful empty state such as **Sin eventos de simulación**. Hiding or changing appearance does not stop or start the engine, discard the log, or affect the sound order.
2. Implement an App-owned observer and a pure helper in `app/src/ui/simulation-events.ts`; the panel reads it, never owns it. Observe accepted, committed `step` state and matching current trip/fault data, not a call to the solver, CSS state, render loops, or transport response before acceptance. Record **Simulación iniciada**, apparatus **Energizado/Desenergizado**, **Protección disparada** for the application's corresponding transition, a real electrical fault, and one end reason (manual Stop, electrical fault, or transport interruption) when a run ends; preserve the distinction in labels even if a fault and terminal reason share one row. Start the new log and zero origin only on successful current-document start; failed/stale attempts do not erase the previous completed log. Retain the stopped/faulted log for inspection until the next successful start or document replacement.
3. Keep the **latest 200 events** for the current/last run, with monotonic sequence, nondecreasing elapsed milliseconds from injected `performance.now()` relative to the accepted start, and an omitted-earlier-events indicator when capped. Define same-sample order in the helper/tests (start first; ordered observed changes; real fault and/or end last). The clock describes observation time, **not** solver timing, cause, or physical precision. Diff unique sets once per observed state change; repeated frames, Strict Mode, view updates, stops, cleanup, and failed/absent frames must never synthesize falling edges. Do not log synthetic press/release or timer-completion events that require new solver evidence. Keep the existing audio, badge, fault dialog, Avisos, and actuator behavior unchanged.
4. Bind the observer and any async callbacks to an opaque per-open document instance token and distinct run token. Mint the document token at **committed** `openText` replacement, not open dialog/drop initiation, filename comparison, sheet change or Save As. On replacement, detach the prior log, invalidate the old App run and `session.stop()` it if running/pending, clear old pulses/pending inputs/snapshot/result like Stop, and reject old start/step callbacks **before** they publish state (check tokens around awaits in addition to the existing session checks). A same-name/identical-file reopen still resets; cancel/rejected open must not. Keep callback dependency identity compatible with standalone initial sample loading. Navigation is fenced to an exact drawing revision without retaining a copy of the document in each event; a post-run edit leaves the historical text readable but disables stale actions. For coil events, resolve literal apparatus keys to a uniquely verified coil record or leave the row informational; don't arbitrarily choose the first of several candidates.

**Gate:** `pnpm --filter electro-simulador exec node --test test/settings.test.ts test/settings-store.test.ts test/simulation-events.test.ts`, then `pnpm test:e2e e2e/simulation-panels.spec.ts e2e/app-engine-fake.spec.ts e2e/simulation-fault.spec.ts` → exit 0. Unit coverage: start/stop/restart, fixed-clock order/200-row cap, duplicate/no-output frames, fault row/end, unresolved/ambiguous targets. Browser coverage: defaults, keyboard check/uncheck, close/toggle agreement, reload and theme switching, hide → observe change → reopen, stop retains log without synthetic edges, proper fault/dialog/Avisos parity, correct sheet/Locate without side effects, late responses during both pending start and running replacement with overlapping IDs/input keys, no visible or actionable stale rows.

## Slice 2 — Pin real controls without changing simulation inputs

1. Add **Controles fijados** only with its working view, `app/src/ui/VirtualControlsPanel.tsx`. Allow pin/unpin of a supported single selected component via `Inspector.tsx`; show helpful empty state, unique label and sheet when references repeat. Use a typed `app/src/ui/pinned-controls.ts` guard shared by pinning and clicking, resolving **exactly one** matching committed record. Start with current push-buttons, maintained switch families recognized by `isPushable`, and standalone selectors recognized by `isChangeover`; reject linked auxiliaries via `linkedProtection`, protections themselves, and ambiguity. No hardcoded Marcha/Paro/Manual names or new action families.
2. Keep pins in App memory for the active open instance and exact committed drawing revision. They survive hide/show, appearance changes, sheet switches and stopping/restarting that run, but clear on any committed drawing change (including undo/redo of edits), replacement, unmount, or reload. Compare against `state.text` or a safe monotonic revision of it (not the whole `EditorState`, transient drag preview, name, or designator-only resolution). This intentional conservative v1 lifetime prevents ID reuse/renumbering and silent retargeting. Clarify the lifetime in the empty/help text.
3. At action time check same owner/revision, `running`, resolved eligibility, and current record identity before invoking existing `activateRecord(id)` once. Buttons are unavailable when stopped; pin/unpin is not actuation. Display pressed/position from existing simulation input state if useful. Do not add a release handler, own pulse timer, synthetic keyboard event, dispatch through an SVG hit target, replay on mount, or broadcast input. Use native buttons; `App.tsx:1933–1938` already guards the general simulation shortcut with `ownsSpaceKey`. If a component binding still receives a focused panel button's activation key, handle propagation locally while preserving the native click. Test that Space and Enter activate exactly once without calling a second global/component action.

**Gate:** `pnpm --filter electro-simulador exec node --test test/settings-store.test.ts test/pinned-controls.test.ts`, then `pnpm test:e2e e2e/simulation-panels.spec.ts e2e/component-shortcut.spec.ts` → exit 0. Test click/keyboard parity with canvas/shortcut (momentary pulse and expiration/retrigger, maintained toggle, standalone selector), auxiliary/invalid and duplicate-record rejection, non-active-sheet usage with no simulated file switch, stopped state, independent preferences and cleared pins on replacement/committed edit, no dirty flag or file-byte change from pin/use/unpin alone.

## Slice 3 — Show topology for one selected component

1. Add **Conexiones en el Inspector** with `app/src/ui/ComponentConnectionsPanel.tsx`, rendered from `Inspector.tsx`; it reads the existing committed selection, no new selection model. Before any selection or with a wire, ambiguous record, or multiple selections, show **Selecciona un componente para ver sus conexiones**. A valid selection with no representable peers shows **No hay conexiones registradas para este componente**; do not declare an entire component unwired based on the table's filtered projection.
2. Add a pure `app/src/ui/component-connection-rows.ts` view projection: reuse `buildConnections(project.records, network)` with the **matching committed document Network**, and derive peers by same `ConnectionRow` as the selected record's terminal. Do not treat every terminal in the containing circuit as connected, merge by designator, guess peers by visually close coordinates, or infer current/conduction. Preserve real terminal labels and use record identity and sheet to disambiguate identical names. If a peer is on another sheet in the actual projection, provide its sheet and use Slice 1's Locate path with validated terminal coordinates. Separate pure tests for legitimate navigation targets from negative network tests proving equal coordinates/names across unrelated sheets do not create a peer.
3. Compute/memoize topology from the committed drawing only while the panel is visible; selection changes may filter a cached projection, not rebuild the topology. Never make panel visibility a dependency of the engine network or update the global table's sheet scope, ordering or position. The panel remains read-only in edit or simulate mode and does not dirty the drawing when locating endpoints.

**Gate:** `pnpm --filter electro-simulador exec node --test test/connections.test.ts test/component-connection-rows.test.ts test/settings-store.test.ts`, then `pnpm test:e2e e2e/simulation-panels.spec.ts e2e/connections-table.spec.ts` → exit 0. Test a real fixture's known terminals, same circuit/different row exclusions, repeated labels and distinct sheets, no-peers and invalid selection states, off/on preference independence, safe Locate, and unchanged floating table and canvas operation.

## Completion, evidence, and delivery gates

- [ ] Each slice has a failing regression before implementation and a passing scoped gate afterwards. At final verification, rerun `pnpm test`, `pnpm test:e2e`, `pnpm build`, and `git diff --check` → exit 0. Confirm `git status --short` lists only authorized targets versus the recorded baseline; no generated artifacts, dependency changes, or unrelated work.
- [ ] Run the app in Chrome at ordinary desktop and compact viewport sizes, in Clásico, Moderno, Neon and Clara. Capture desktop/compact evidence (screenshots or equivalent) and record browser, viewport, fixture, and outcome. Verify clean first load, keyboard submenu and close, panels open together without hiding the schematic or stealing input, live changes while hidden, Locate while running, and persistence after reload. Report untested modes explicitly; a skipped browser is not a pass.
- [ ] Preserve the .cad byte round-trip and editor dirty/history behavior; verify known fixtures and assert panel-only actions do not alter file payload. Preserve real click/shortcut/Stop, fault, and connections-table behavior. Run all live-E2E gates on the real TypeScript engine as well as deterministic fake-executor cases where specified (do not duplicate every test in both).
- [ ] Each slice is one reviewable, rollbackable unit with production and regression coverage together. Inspect authored diff size/risk before delivery; if projected or actual changes exceed the 400-line review budget, stop and get a chain/exception decision. Do not create a PR chain yourself; this plan is authorization to implement only when the user requests it.
- [ ] Follow repo instructions for immutable target and bounded review: after each completed implementation target, reuse an exact valid receipt or explicitly start one `review/start(target)` per policy; no review budget at delivery gates. Validate the same content-bound receipt with native `gentle-ai review-validate` before any authorized commit/push/PR. Missing, invalidated, scope-changed or escalated means follow native routing/fail closed. Never stage unrelated work; no commit, push or PR without explicit authorization. If authorized, use conventional commits without AI attribution. Update this plan's index row to DONE only after all slices pass; report narrower completion otherwise.

## STOP conditions

- The execution shell cannot provide the manifest-required Node and pnpm versions. Report the versions and the setup blocker before editing.
- Current code no longer has the cited single-document ownership or accepted-result boundaries (for example 010 has landed); rebase the plan rather than silently implementing alternate lifecycle logic.
- A mandatory baseline or focused gate fails twice after reasonable scoped diagnosis, Chrome cannot launch, or only mocked output can be shown as evidence. Record exact command/error and identify the unverified gates.
- A stale result, wrong-document action, reused ID, ambiguous endpoint, or stop-generated edge survives the new fences. Do not suppress the test or use document name/designator as a substitute for identity.
- Required scope extends to format/solver/protocol, save/open semantics beyond active-run detachment, new cross-sheet topology, dependencies, security policy, or review-gate bypass. Do not proceed without an explicit scope decision.

## Maintenance notes

When document ownership evolves, keep log and pins owned by the originating document/run/revision; only visibility is an application preference. If measured signals or playback are added later, define independently verified data and timing contracts before drawing graphs. When terminal projection changes, review the context panel and floating table with the same fixtures so neither invents connectivity.

## Execution evidence

All three slices are implemented on `motor-frontera` as review-sized units, `96858cf..c87d0cc`, every commit under the 400-line review budget:

| Commit | Content | Authored lines |
|---|---|---|
| `eb46049` | Pure connection projection by connection row | 359 |
| `d5ca302` | Projection edge and negative-network tests | 208 |
| `99674e4` | `conexionesInspector` preference and its tests | 67 |
| `728c305` | Section view `ComponentConnectionsPanel` | 194 |
| `5e63f7a` | Section rendered from the Inspector, topology memoised | 62 |
| `9727caa` | Layout fix: edge strip clear of the insertion bar and the drawer | 93 |
| `2bc14cd` | Browser coverage for the section | 265 |
| `dd88666` | Geometry tests for the two overlaps | 214 |
| `c87d0cc` | Visual sweep evidence and captures | 266 |

### Automated gates on the final tree

- `pnpm test` → 1121 tests, 1116 pass, 0 fail, 5 skipped in a quiet run; under parallel load one or both of the pre-existing timing-scaling tests (`test/parse-perf.test.ts`, `test/wiring-performance.test.ts`) trip and pass in isolation (2/2 and 1/1 verified). No parser, wiring or model file is touched by this plan.
- `pnpm test:e2e` → 95 passed, 2 skipped, 6 failed. A differential run against the base commit proves all six pre-existing: `canvas-hover.spec.ts:20` and `component-insertion-bar.spec.ts:142` fail identically at `96858cf`; `editor-smoke.spec.ts:166` and `:202` expect the sample `arranque-paro-motor-3f.cad` while `app/src/ui/samples.ts` starts with `motor_con_inversion_giro.cad` in both trees; `editor-smoke.spec.ts:620` and `:142` wait for a «Atajos del lienzo» button that does not exist in either tree; `editor-smoke.spec.ts:640` fails at base and passes on the final tree. The four spec files and `samples.ts` are byte-identical between the two commits.
- `pnpm build` → exit 0 (`tsc --noEmit` plus Vite). `git diff --check` → clean.

### Visual sweep

Recorded in `docs/pruebas/paneles-011/README.md` with eight captures (Clásico, Moderno, Neon, Clara × 1440×900 and 1024×680), Chrome 158.0.8127.89, fixture `arranque-paro-motor-3f.cad`, eighteen checks per combination, zero console errors. The sweep found two layout defects — the insertion bar covering log rows, and the open Inspector leaving the strip's controls pointer-unreachable — both fixed in `9727caa` and pinned by geometry tests in `dd88666`.

### Native review and closure

Native `assess` of the exact committed range read `medium` with `reviewDue: false` (`under_budget`). An explicit review was requested anyway: `inspect` returned a ready target, but `START` answered `consent-declined-this-candidate` with `lineage_created: false`, so no lineage and no receipt exist for this candidate. The human accepted that `not-due` assessment as the delivery evidence for this plan on 2026-12-02, with the receipt absent rather than validated.

### Not proven

Pins clearing on reload or unmount cannot be observed by a test: they are React state only. The topology memo not recomputing on selection change is reviewed in code — selection is not among its direct dependencies — not asserted by a test, because that would need a production test hook. Cross-sheet peer Locate is unit-tested through the projection only: the current projection cannot produce a cross-sheet row because nets are keyed by sheet, and the available fixtures have one sheet. The 200-row cap, the transport-interruption end row and a late-response race across a document replacement are covered by unit and existing late-result tests, not by a browser case with both panels open.
