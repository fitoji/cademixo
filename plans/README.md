# Implementation Plans

Generated from the read-only Electro-Simulador audit on 2026-11-21. Execute in order; each plan is scoped to the existing React/Vite app and should stop rather than broaden scope.

## Execution order & status

| Plan | Title | Priority | Effort | Depends on | Status |
|------|-------|----------|--------|------------|--------|
| 001 | Add browser smoke coverage for critical editor flows | P1 | M | — | DONE |
| 002 | Preserve dirty documents when opening a file | P1 | S | 001 | DONE |
| 003 | Measure cable-drag preview cost before optimizing | P2 | M | 001 | TODO |
| 004 | Detect CADe-style short circuits and earth leakage | P1 | M | — | DONE |
| [006](006-isolate-canvas-move-preview.md) | Isolate the Canvas component-move preview | P1 | M | 001 | DONE |
| [007](007-headless-rust-engine-parity.md) | Prove one electrical case in Rust without a GUI | P1 | M | — | TODO |
| [008](008-route-app-simulation-through-engine-execute.md) | Make App simulation use the versioned engine port | P1 | M | — | DONE |
| [009](009-recover-executor-and-add-opt-in-rust-adapter.md) | Recover stalled executors and add an opt-in Rust adapter | P1 | M | 008; 007 for Cuts 2–3 | DONE |
| [010](010-coordinate-open-document-simulation.md) | Open independent CAD documents and navigate their sheets | P1 | L | 008; 009; preserve 011 behavior | IN PROGRESS — cuts 1–3 verified, cut 4 core implemented; E2E and close-out open |
| [011](011-optional-simulation-panels.md) | Add optional simulation panels to the active schematic | P2 | L | 008; 009 (independent of 010) | DONE |
| [012](012-add-sheet-to-active-document.md) | Add a sheet to the active CAD document | P2 | M | 010 Cuts 1–2 only | DONE (safe subset: one canonical title appended after a verified terminal title; wide-file/CADe gate still open) |
| [013](013-neon-theme-motion.en.md) | Add state-driven lighting and motion to the Neon chrome | P3 | M | 011 (delivered panels must keep working) | DONE (CSS-only lighting; configurable intensity left as a decision gate) |

Status values: TODO | IN PROGRESS | DONE | BLOCKED (with one-line reason) | REJECTED (with one-line rationale).

## Dependency notes

- 002 uses the browser harness from 001 to prove the user-visible no-data-loss behavior in both picker paths.
- 003 uses the browser harness from 001 to measure preview latency on a real fixture. It must not optimize if the baseline does not show a user-visible problem.
- 010 can start with document tabs, sheet navigation, safe close/save, and active-document simulation. All-documents mode and operator input sharing remain gated on controlled Windows D1 evidence; H1/H2 do not block those first cuts.
- 012 shipped its safe subset: one blank page appended to documents whose last record is already a title block; documents with records after their last title (most CADe-written files) are rejected with a visible reason. The wider-file strategy and the CADe_SIMU V4 compatibility gate remain open before general page creation.
- 013 ships as two files. [013-neon-theme-motion.md](013-neon-theme-motion.md) preserves the original proposal unchanged; [013-neon-theme-motion.en.md](013-neon-theme-motion.en.md) is the applied version — the one the review and the implementation followed. Where they disagree, the applied version wins, and it lists the rejected draft items with their evidence.
- 013 shipped as CSS-only lighting over selectors that already existed: `index.css`, `diagram.css`, `DESIGN.md`, contrast coverage for OKLCH and one motion-contract test, with no `.tsx` change. Its first fix closed an existing gap: `.mark` pulsed forever with no reduced-motion override. A configurable intensity remains a decision gate with a config-contract price.

## Findings considered and rejected

- Parser O(n²) and cross-sheet network-key issues: not repeated here because current code has already fixed both.
- Beta-pinned `@ui-sdk` packages: monitor during upgrades; package metadata alone does not establish a defect or justify a migration plan.
- Splitting `App.tsx` by file length alone: defer until a concrete workflow or testability seam gives the extraction a measurable benefit.
