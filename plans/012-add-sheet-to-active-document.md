# Plan 012 — Add a sheet to the active CAD document

Add **Nueva hoja** to the existing **Hojas** controls. Append and select one blank page in the active document; one undo removes it and redo restores it. Saving and reopening must preserve all pages and their records. **Do not ship an unrestricted append operation:** current parsing makes a blind append unsafe for common edited files.

| Status | Priority | Effort / risk | Depends on | Planned against |
|---|---|---|---|---|
| DONE for the safe subset (browser + save/reopen gates green); general page creation still gated | P2 | M / high (file integrity) | Verified Plan 010 Cuts 1–2 document/sheet ownership, not Cuts 3–4 | `1831406`, 2026-12-03, plus local Plan 010 working changes |

## Quick path

1. Reproduce the file-structure failure with real fixtures; write the acceptance gate before the writer.
2. Implement safe app-side append for the proven compatible subset. Reject unsupported cases without edits.
3. Prove browser interaction and actual save/reopen, then meet the wider-file and CADe rollout gates before calling this general sheet creation.

The user manually verified opening multiple documents and retaining edits across tabs. That is not verification of handle isolation, close, sheet creation, or the Playwright gate. The focused browser harness did not launch Chrome in this environment, even after escalation. Do not mark runtime verification passed.

## Current behavior and the failure to prevent

| Source | Relevant behavior |
|---|---|
| `app/src/format/blank.ts:1–18`, `app/test/blank.test.ts:14–38` | `blankDocument` is a complete `CADe_SIMU` file with one actual code-20000 title record (ID 0), derived from CADe. Reuse its canonical title record, not another full header, an arbitrary marker, or the previous project's title metadata. |
| `app/src/model/project.ts:311–357` | `ranges.push({ start, end: title + 1, title })`: title records terminate ranges. The last range is extended through any subsequent records; if there are no title records an implicit sheet contains all records. A file with zero records is not a valid new document. The serializer preserves header, prefix, and raw record order. |
| `app/src/format/cade.ts:72–124`, `app/src/model/project.ts:467,505–507` | The parser uses heuristic match spans and an anchored-ID floor; valid existing IDs can repeat (CEJ). A new boundary can change the parse without breaking text round-trip. Allocate globally fresh safe-integer IDs with the existing max-ID seam and confirm round-trip; never normalize existing IDs or only compare their sets. |
| `app/src/editor/state.ts:71–141,267–287,782+`, local `app/src/ui/App.tsx:2593–2632` | Editor commits store full text, push one undo entry and mark dirty. Undo/redo restore text and currently carry the dirty flag rather than tracking saved revisions. Existing insertion/routing can append records at EOF without an active-sheet target. |
| `app/src/ui/Palette.tsx:158–172,301–325`; local `App.tsx:1577–1617,1992–2006,2750–2758` | Both palette orientations already expose sheet selection. In local Plan 010 the active sheet is document-owned and clamped. Use the existing owner-specific update and transient cleanup. `titleLayout` currently parses the **last** trailer across document text (`app/src/model/title-block.ts:78–84`), not necessarily the selected sheet's title record. |
| `app/src/format/mixo-revision.ts:37–56`; local `App.tsx` save/open flow | CAD and mixo saves use the full drawing, not only the active view. Reuse the existing write/read path and verify actual emitted bytes; preserve sidecars, owner guards, and the distinction between download and confirmed save. |

**Verified read-only examples:** blank starts with a terminal title; `arranque-paro-motor-3f.cad` ends at title ID 51 and safely goes 1 → 2 in a simple candidate; `inversion-giro-cej.cade` ends at title ID 201 and goes 2 → 3 without changing old per-record sheet assignment. Conversely, appending one title to `ej0def.cad` cuts its original 31-record sheet after record index 14 and moves 16 records to the new sheet. `inversion-giro-mini.cade`, `marcha_motor.cad`, and an initially blank drawing after ordinary insertion also have a suffix after their title. An implicit sheet with no title does not gain a separate page by appending one title. These are app parser observations, not native CADe writer claims.

## Scope and preflight

- Record `git status --short --branch`, HEAD, and `git diff --stat 1831406..HEAD -- app/src/{editor,format,model,ui} app/test app/e2e`. Recheck the relevant local Plan 010 WIP anchors on the agreed target; preserve existing dirty files, reports, and prior user work. Use an authorized clean target with verified Cuts 1–2 or stop integration until ownership is available.
- Allowed: a focused `app/src/editor/add-sheet.ts`, single history edit in `editor/state.ts`, canonical blank helper/generator only if needed (the file is generated), additive narrow accessors in `ui/open-documents.ts`, `ui/App.tsx`, `ui/Palette.tsx`, and focused tests/verified fixtures. Keep title-block writing, save formats, simulation engine, topology, parser heuristics and wiring geometry out of scope. No sheet delete, reorder, renumber or duplicate, inter-sheet connectors, page setup redesign, or document creation.
- Follow project React and modern-web-guidance skills before editing UI. Expose one keyboard-accessible native-button action per layout with a focus indicator and stable **Nueva hoja** accessible name. The action is unavailable during running/pending simulation, when there is no active document, or when structural preflight cannot make the change safe. Explain the reason; never display an apparent page that was not added to the document.

## Step 1 — Prove the intended record shape

Create `app/test/add-sheet.test.ts`; write RED first with the matrix below. Put pure candidate construction and validation in `app/src/editor/add-sheet.ts`, following the discriminated-result pattern used by `applyDragResult`. The safe first cut is exactly **one new canonical title record at EOF** after a verified existing terminal title, giving the new final page zero drawables.

1. Parse the source once; require an unambiguous supported terminal title and a valid nonempty project. Derive a single record from `blankDocument(fixedDate)` and rewrite **only the new record's** leading ID via existing helpers. No duplicate magic, placeholder text, copied project labels, or renumbering. Preserve every old byte and record order (including Latin-1 text and CRLF/LF/none; do not trim). Add a record boundary only in an already proven format; the current model uses direct concatenation, so there is no universal new newline rule.
2. Reparse and validate the **actual candidate text** before committing. Assert full parse/serialize and existing encode/decode round-trip; same header/prefix; previous exact raw bytes as the unchanged prefix; same number/order/identity/bytes and sheet assignment for every existing record (compare by index, including repeated IDs); unchanged existing sheet ranges and title ownership; exactly one fresh code-20000 record in one additional final sheet, with no inherited drawables and a readable title. This preflight is required even if EOF looks safe.
3. On failure return a typed reason and the original state unchanged; do not throw from a UI event, make a phantom page, create a second header, shift a title ahead of/behind old records, or create an apparent page by moving parser boundaries.

| Test input | Expected first-cut result |
|---|---|
| Deterministic `blankDocument`, `arranque-paro-motor-3f.cad` | One → two; new blank page; original records and raw bytes unchanged. |
| `inversion-giro-cej.cade` | Two → three; old ranges/order/IDs/title data unchanged despite existing duplicate IDs. Test different old title layouts; do not rely on labels as identity. |
| `ej0def.cad`; canonical blank after adding a component; titleless fixture derived by removing the title from a test copy | Reject safely with a reason; no text/history/dirty/active-page change and no reassignment of old drawables. Repeat after creating and editing a new final page. |
| Non-ASCII raw content/line ends, ID at safe-integer limit, malformed boundary/empty input | Supported line endings and encoding survive exactly when preflight passes; invalid candidate/IDs are rejected without mutation. |

**Gate:** `(cd app && pnpm exec node --test test/add-sheet.test.ts test/blank.test.ts test/sheets.test.ts test/title-block.test.ts)` exits 0.

## Step 2 — Commit and navigate once, using the active owner

1. Route the accepted candidate through **one** `EditorState` history commit and apply text plus new active sheet to the captured `DocumentId` in a single owner update. Do not call `setActiveSheet` against its old sheet count. If the active owner or committed revision changed, or a run is starting/active, do nothing. Clear unfinished cable/placement/preview/old selection/Locate as on a sheet switch; fit the new page without borrowing another tab's viewport.
2. Undo removes the addition in one action and clamps an absent selected sheet. Redo restores exactly the prior candidate bytes and sheet count; keep the current valid page and allow selecting the restored page. Test add → save → undo → save again, redo, and diverging undo → add → save. When saved content changes, the active tab must become dirty even though current pure undo/redo carry the previous flag. Solve narrowly at the editor owner/change boundary or stop if a larger saved-revision refactor is necessary. A rejected add or navigation never changes history/dirty state; another tab never receives this change.
3. Render the canvas title/frame from the active sheet's **own** raw title when it can be parsed, not the last trailer across the full document. Keep multi-sheet title **writing** out of scope; if a visible earlier page's command can write to the newly appended page, stop rollout until there is an owner-aware writer or explicitly scoped guard. Prove ordinary insertion inside the **new final page** appears there and persists. Existing earlier-page insertions going to EOF are a separate limitation; do not advertise general multi-page editing until that path is safe.

**Gate:** `(cd app && pnpm exec node --test test/add-sheet.test.ts test/open-documents.test.ts test/sheets.test.ts test/title-block-layout.test.ts)` exits 0. Playwright `pnpm test:e2e e2e/add-sheet.spec.ts e2e/open-documents.spec.ts e2e/title-block.spec.ts` runs actual scenarios in both palette layouts, including two documents, dirty/undo/redo branches, switching, rejection and visible page identity. The other tab's bytes, history, viewport and sheet must remain unchanged.

## Step 3 — Prove save, reopen, and rollout limits

- Add save/reopen cases to `app/e2e/add-sheet.spec.ts`: valid `.cad` and `.cade` source opened into cadeMixo and saved via existing CAD path (respect current extension normalization); valid `.mixo` saved via its existing path. Exercise a controlled native write/close/re-read and the browser download alternative without claiming download confirms a physical write. Capture actual output bytes, open them again through the normal importer, and verify all prior records including older sheets, the new page's records, order/ranges, and mixo metadata/bindings. Select a non-final page when saving at least once. Two documents with colliding IDs must still write to their own destinations. Use existing file-picker doubles and byte assertions from `editor-smoke.spec.ts` and `mixo-safe-save.spec.ts`.
- **Production/general feature gate:** resolve populated suffix and titleless/new CAD behavior with a validated strategy that preserves association and original record order, or explicitly narrow product scope and report those cases as unsupported. Before asserting/supporting general Windows authoring, characterize a bounded CADe_SIMU V4 before/after pair for adding a page, or design a robust candidate preserving order/association and verify the emitted CAD by opening, switching sheets, saving a copy and reopening in CADe. Use controlled single-page populated suffix, titleless/new and known multi-page input; record boundaries, fixture hashes and retained records. Stop on merged, missing or relocated records/pages. Existing simulation and page-size reports do not prove creation syntax. H1/H2/D1 are **not prerequisites** for app-side sheet creation; do not change simulation rules.

**Gate:** `pnpm test:e2e e2e/add-sheet.spec.ts e2e/open-documents.spec.ts e2e/editor-smoke.spec.ts e2e/mixo-safe-save.spec.ts` passes with a working Chrome, then `pnpm test`, `pnpm test:e2e`, `pnpm build`, and `git diff --check` exit 0. Run commands from repo root with Node >=24.22.1 and pnpm 12.15.0. No new dependencies.

## Stop / done

- **Stop** on changed bytes/order/sheet ownership of anything pre-existing, orphaned components, invalid or ambiguous boundaries, dirty-history mismatch, cross-tab effects, wrong-page edit callbacks, or an inaccessible browser gate. Record exact command, counts, fixture and remaining proof; mocked-only runtime output or a launch failure is not a pass.
- **Done for the safe subset** only with structural, browser, save and reopen checks passed and unsupported common cases clearly surfaced. It is not completion of general page creation. Update the index with the scope actually proven; no commit/push/PR without explicit authorization. At delivery use the repo's content-bound receipt and native validator without reopening review at lifecycle gates.
- **Done for production general use** after the wider-file strategy and separate CADe compatibility gate above, with safe editing behavior or explicit UI limitations. Keep old-fixture preservation assertions when any future sheet mutation is added.
