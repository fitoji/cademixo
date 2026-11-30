# Plan 006: Isolate the Canvas component-move preview

**Status:** DONE (2026-11-30) · **Priority:** P1 · **Effort:** M · **Risk:** Medium · **Planned at:** `4750958` (2026-11-30)

> Verified on `4750958`: focused node tests 26/26, new `component-move-preview.test.ts` 7/7, `tsc --noEmit` clean, `pnpm --filter electro-simulador test` 1013/1013. `editor-smoke.spec.ts` 25 passed and 2 pre-existing failures (`starts with the first sample loaded`, `saving successfully before opening…`) reproduced on the stashed baseline. Move trace: no new network builds (0 during the gesture, 2 at start, 6 on release, same as baseline); p95 33.4 ms and release 4.3–5.1 s after vs 33.4 ms and 4.3–5.0 s on a same-session baseline re-run — the earlier 16.8 ms baseline was run-to-run variation, not a regression.

Extract the synchronous, non-mutating calculation for one gesture: dragging selected components, including attached wires. Keep pointer handling and rendering in React, and leave final document edits and undo with the existing editor. This prepares a boundary for future Rust work without choosing a transport or migrating code to Rust.

## Start here

1. Run `git diff --stat 4750958..HEAD -- app/src/ui/Canvas.tsx app/src/ui/App.tsx app/src/editor app/test/cable-move-preview-commit.test.ts app/e2e`. Recheck the anchors below against your target branch before editing. The Graphify map came from `main:graphify-out/graph.json`; the behavior was checked on `4750958`. Branch differences in UI presentation are not part of this task.
2. Read `Canvas.tsx` around `cableCtx`, `orthogonalPlan`, `dragDelta`, `moveRejection`, and `applyEffects`; read `App.tsx:onDragCommit` for the consumer boundary. Load the project's modern-web-guidance and React best-practices skills before touching client code.
3. Run the focused tests and record the browser trace before editing. If the baseline fails, report the exact case and do not change the baseline to make the refactor pass.

## Boundaries to preserve

| Responsibility | Current behavior to retain |
| --- | --- |
| Canvas interaction | `onPointerMove` dispatches through the existing `editor/wiring/controller.ts` state machine; the `move` preview stores `dx`/`dy` locally rather than calling `App.onDragPreview`. The `commit` and `cancel` effects clear the local preview. Keep pointer capture, snapping, Escape and `pointercancel` semantics unchanged. |
| Move calculation | `actual` uses `moveDelta`; `ortogonal` calls `prepareCableMove(..., { groups: false })` with the existing pins/network and reuses the context while only `dx`/`dy` change. `planCableMove(..., { validate: false })` produces a proposal or a rejection; `cablePlanToDelta` converts accepted proposals. |
| Document edit | On a commit effect, `App.onDragCommit` calls `applyDragResult(state, op, mode)`. Keep validation here. A preview is not an authorization to mutate the document, change topology, or create an undo entry. |

## Implementation order

1. **Characterize behavior.** Reuse the Node tests listed below. Add or extend browser coverage in `app/e2e/editor-smoke.spec.ts`: a valid connected-component drag visibly previews before release with no new undo entry; release creates one edit and one undo restores the original; `pointercancel` and Escape clear the preview without changing the document or undo history. Do not use arbitrary sleeps. Reuse the existing reachable-component helper and wait for observable DOM state.
2. **Extract calculation, not event handling.** Add `app/src/editor/wiring/component-move-preview.ts`. Suggested split: `prepareComponentMovePreview(records, selection, pins, network, mode)` and `projectComponentMovePreview(context, motion)`. Return a typed result that distinguishes idle, accepted delta, and rejection (reuse the existing rejection type); do not turn rejection into a zero-delta move. Accept existing model types and the current mode values without importing UI settings. No React, DOM, IPC, IO, or mutation. Preserve the two memoization stages: context depends on stable document/selection/pins/network/mode; projection additionally depends on motion. Do not build a new network or prepare routing on each pointer move.
3. **Wire the Canvas to the extracted module.** Swap the component-move calculation only; preserve `dragDelta`, the existing rejection UI for the target branch, `applyEffects`, and all `onDrag*` callback behavior. Add unit tests in `app/test/component-move-preview.test.ts` for idle, `actual` equality with `moveDelta`, and `ortogonal` acceptance/rejection and geometry for fixtures exercised by `cable-move-preview-commit.test.ts`. Use the same `groups: false` preparation as Canvas in the new tests. Cover repeated deltas on a reused context; confirm inputs remain unchanged.
4. **Verify and report.** Run the gates below on the same target, report before/after frame-interval and release metrics, and include changed paths and any remaining ambiguity. No commit, push, or PR unless separately authorized. Once verified, update the plan index status.

## Verification gates

From repository root with the workspace's Node and pnpm versions:

```sh
pnpm --filter electro-simulador exec node --test test/cable-move-preview-commit.test.ts test/move-delta.test.ts test/wiring-controller.test.ts
pnpm --filter electro-simulador exec node --test test/component-move-preview.test.ts
pnpm --filter electro-simulador exec playwright test e2e/editor-smoke.spec.ts
pnpm --filter electro-simulador exec tsc --noEmit
pnpm --filter electro-simulador test
```

All must exit 0; the new-file command applies after extraction. For the performance gate, run `PREVIEW_TRACE=1 PREVIEW_TRACE_GESTURE=move PREVIEW_TRACE_PROFILE=0 PREVIEW_TRACE_OUT=/tmp/cademixo-move-before.json pnpm --filter electro-simulador trace` on the baseline, then repeat with `cademixo-move-after.json`. Use the same machine, Chromium, fixture, gesture parameters, and mode. Compare p95 frame interval during drag, pointerup-to-confirmed-DOM latency, and network rebuild counts. Frame interval is a responsiveness proxy, not pointer-to-paint latency. No new rebuilds during the gesture; if metrics reproducibly worsen beyond run-to-run variation, stop and report the evidence.

## Scope and stop conditions

Only modify `app/src/ui/Canvas.tsx`, the new preview module/test, `app/e2e/editor-smoke.spec.ts`, and the plan index status. `App.tsx`, existing geometry/validation algorithms, segment/vertex previews and their fallback, wire creation, SVG rendering, simulation, and file formats are out of scope. Do not introduce Rust, WASM, IPC, or a generic editor facade. If anchors drift materially, preview/commit behavior disagrees at baseline, or the extraction requires changing final validation or another gesture, stop and report rather than broadening the slice.

Future slice: use the same boundary for segment/vertex only after independently characterizing their existing fallback to the document. The electrical simulation port in `docs/plan-frontera-react-motor-rust.md` is separate.
